import Module from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const emptyServerOnly = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "node_modules",
  "server-only",
  "empty.js",
);

const moduleWithLoad = Module;
const originalLoad = moduleWithLoad._load;

moduleWithLoad._load = function patchedLoad(request, parent, isMain) {
  if (request === "server-only") {
    return originalLoad.call(this, emptyServerOnly, parent, isMain);
  }
  return originalLoad.call(this, request, parent, isMain);
};
