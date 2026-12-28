import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/cut-release-snapshot.mjs", import.meta.url));

function fixture(t, fail = false) {
  const root = mkdtempSync(join(tmpdir(), "release-snapshot-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (path, content, mode) => writeFileSync(join(root, path), content, { mode });
  for (const path of ["docs", "data", "release/docs/internal", "bin"]) {
    mkdirSync(join(root, path), { recursive: true });
  }
  put("docs/guide.md", "current guide");
  put("docs/README.md", "current readme");
  put("docs/.source-sha", "newer-sync");
  put("data/plugin-registry.json", "current registry");
  put("release/docs/guide.md", "released guide");
  put("release/docs/archive-only.md", "released only");
  put("release/docs/README.md", "release readme");
  put("release/docs/.source-sha", "old source");
  put("release/docs/internal/private.md", "internal guidance");
  put("release/plugin-registry.json", "old registry");
  put(
    "bin/npx",
    [
      "#!/bin/sh",
      "set -eu",
      'test "$*" = "--no-install docusaurus docs:version 10.3"',
      'test "$(cat docs/guide.md)" = "released guide"',
      "test ! -e docs/internal",
      "test ! -e docs/README.md",
      "test ! -e docs/.source-sha",
      fail ? "exit 7" : "mkdir -p versioned_docs && cp -R docs versioned_docs/version-10.3",
    ].join("\n"),
    0o755,
  );
  return {
    run: () =>
      spawnSync(process.execPath, [script, "release/docs", "10.3"], {
        cwd: root,
        env: { ...process.env, PATH: join(root, "bin") + ":" + process.env.PATH },
        encoding: "utf8",
      }),
    read: (path) => readFileSync(join(root, path), "utf8"),
    has: (path) => existsSync(join(root, path)),
  };
}

test("snapshots the release docs without rewinding current docs or registry data", (t) => {
  const f = fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(f.read("versioned_docs/version-10.3/guide.md"), "released guide");
  assert.equal(f.read("versioned_docs/version-10.3/archive-only.md"), "released only");
  assert.equal(f.read("docs/guide.md"), "current guide");
  assert.equal(f.read("docs/README.md"), "current readme");
  assert.equal(f.read("docs/.source-sha"), "newer-sync");
  assert.equal(f.read("data/plugin-registry.json"), "current registry");
  assert.equal(f.has("docs/archive-only.md"), false);
  assert.equal(f.has("versioned_docs/version-10.3/internal"), false);
});

test("restores current docs if the Docusaurus snapshot command fails", (t) => {
  const f = fixture(t, true);
  const result = f.run();
  assert.equal(result.status, 7, result.stderr);
  assert.equal(f.read("docs/guide.md"), "current guide");
  assert.equal(f.read("docs/.source-sha"), "newer-sync");
  assert.equal(f.read("data/plugin-registry.json"), "current registry");
  assert.equal(f.has("docs/archive-only.md"), false);
});
