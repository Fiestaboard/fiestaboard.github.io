// Docusaurus snapshots its current docs directory. Temporarily supply the
// tagged docs without publishing them over the site's independent docs sync.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const [releasePath, version] = process.argv.slice(2);
if (!releasePath || !/^\d+\.\d+$/.test(version ?? "")) {
  console.error("Usage: node scripts/cut-release-snapshot.mjs <release-docs> <major.minor>");
  process.exit(2);
}

const source = resolve(releasePath);
const docs = resolve("docs");
const scratch = mkdtempSync(resolve(".snapshot-docs-"));
const original = join(scratch, "current");
const tagged = join(scratch, "tagged");
const excluded = new Set([".source-sha", "README.md", "internal"].map((name) => join(source, name)));

try {
  cpSync(source, tagged, { recursive: true, filter: (path) => !excluded.has(path) });
  renameSync(docs, original);
} catch (error) {
  // The original has not moved if either preparation step fails.
  rmSync(scratch, { recursive: true, force: true });
  throw error;
}

try {
  renameSync(tagged, docs);
  try {
    const result = spawnSync("npx", ["--no-install", "docusaurus", "docs:version", version], { stdio: "inherit" });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    renameSync(docs, tagged);
  }
} finally {
  // If restoring the original fails, retain the backup for recovery.
  renameSync(original, docs);
  rmSync(scratch, { recursive: true, force: true });
}
