// Folders for the tests. They go when the tests are over, with everything in them.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const made = [];
process.on("exit", () => {
  for (const dir of made)
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {} // a leftover folder is no reason to fail
});

export function tmp(name) {
  const dir = mkdtempSync(join(tmpdir(), `bespoke-${name}-`));
  made.push(dir);
  return dir;
}
