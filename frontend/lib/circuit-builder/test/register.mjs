import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// frontend/ root (this file is frontend/lib/circuit-builder/test/register.mjs)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function isNotFound(err) {
  return Boolean(err) && err.code === "ERR_MODULE_NOT_FOUND";
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    let target = specifier;
    if (specifier.startsWith("@/")) {
      target = pathToFileURL(path.join(root, specifier.slice(2))).href;
    }
    try {
      return nextResolve(target, context);
    } catch (err) {
      const relative = target.startsWith(".") || target.startsWith("file:");
      if (isNotFound(err) && relative && !/\.[cm]?[jt]sx?$/.test(target)) {
        return nextResolve(target + ".ts", context);
      }
      throw err;
    }
  },
});
