// The folder that a look writes into. It may be somebody's own, so a file that no look has made stays as it is.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const mark = data => createHash("sha1").update(data).digest("hex").slice(0, 12);

// A name that nothing in the folder has yet, or only something of ours.
export function free(dir, name, ours = () => false) {
  while (existsSync(join(dir, name)) && !ours(name)) name = `look-${name}`;
  return name;
}

export function shelf(dir) {
  // The list of what a look has written there. Those of earlier versions name no files.
  const read = name => {
      try {
        const l = JSON.parse(readFileSync(join(dir, name), "utf8"));
        return l.by === "bespoke look" || (Array.isArray(l.craft) && Array.isArray(l.signs)) ? l : null;
      } catch {
        return null;
      }
    },
    list = ["look.json", "look-look.json"].find(read) || free(dir, "look.json"),
    earlier = read(list) || {},
    files = {}, // each with a mark of what is in it
    unchanged = (name, was) => {
      try {
        return basename(name) === name && mark(readFileSync(join(dir, name))) === was;
      } catch {
        return false;
      }
    };

  // Pictures left here by an earlier look would be taken for this one's. Its PDF may be the finished piece, so that only
  // goes when the same piece is printed again.
  for (const [name, was] of Object.entries(earlier.files || {}))
    if (unchanged(name, was)) name.endsWith(".pdf") ? (files[name] = was) : rmSync(join(dir, name));

  let closed = false;
  return {
    earlier,
    pictures: () => Object.keys(files).filter(f => f.endsWith(".jpg")),
    put(name, data) {
      const own = free(dir, name, n => n in files);
      writeFileSync(join(dir, own), data);
      files[own] = mark(data);
      return join(dir, own);
    },
    // Once only, and also when a look breaks off, or the next one would not know what it left.
    close(result) {
      if (closed) return;
      closed = true;
      try {
        writeFileSync(join(dir, list), JSON.stringify({ by: "bespoke look", readers: earlier.readers, ...result, files }, null, 1));
      } catch {} // a full disk is told by whatever was being done
    }
  };
}
