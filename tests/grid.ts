import { readFileSync } from "node:fs";

// Node may return a small file as a slice of a larger shared buffer.
// Copy exactly the bytes a browser would receive, including any odd trailing byte.
export function readGrid(path: string) {
  const bytes = readFileSync("public/data/" + path);
  return new Uint16Array(Uint8Array.from(bytes).buffer);
}
