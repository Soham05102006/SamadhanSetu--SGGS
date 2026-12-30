import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import ts from "typescript";

const rootDir = process.cwd();
const origResolve = Module._resolveFilename;

Module._resolveFilename = function (request, parent, isMain, options) {
  let target = request;
  if (target.startsWith("@/")) {
    target = path.join(rootDir, "src", target.slice(2));
  } else if (target.startsWith(".") && parent?.filename) {
    target = path.resolve(path.dirname(parent.filename), target);
  }
  if (!path.extname(target)) {
    for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
      if (fs.existsSync(target + ext)) {
        return target + ext;
      }
    }
    if (fs.existsSync(path.join(target, "index.ts"))) {
      return path.join(target, "index.ts");
    }
  }
  return origResolve.call(this, target, parent, isMain, options);
};

const req = Module.createRequire(import.meta.url);
req.extensions[".ts"] = function (mod, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      resolveJsonModule: true,
      jsx: ts.JsxEmit.React,
    },
  });
  return mod._compile(outputText, filename);
};

const entry = process.argv[2];
if (!entry) {
  console.error("Usage: node scripts/run-ts.mjs <file.ts>");
  process.exit(1);
}
req(path.resolve(rootDir, entry));
