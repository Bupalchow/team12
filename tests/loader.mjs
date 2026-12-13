// Test-only module hooks: resolves the "@/" alias and extensionless imports, and compiles .ts with the
// project's own TypeScript. No extra dependencies.
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ts = createRequire(path.join(ROOT, "package.json"))("typescript");

function tryExt(p) {
  for (const e of [".ts", ".tsx", "/index.ts", ".json"]) if (fs.existsSync(p + e)) return p + e;
  return fs.existsSync(p) && fs.statSync(p).isFile() ? p : null;
}

export async function resolve(spec, ctx, next) {
  if (spec.startsWith("@/")) {
    const f = tryExt(path.join(ROOT, spec.slice(2)));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  if ((spec.startsWith("./") || spec.startsWith("../")) && ctx.parentURL?.startsWith("file:")) {
    const f = tryExt(path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), spec));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  return next(spec, ctx);
}

export async function load(url, ctx, next) {
  if (url.startsWith("file:") && url.endsWith(".ts")) {
    const src = fs.readFileSync(fileURLToPath(url), "utf8");
    const out = ts.transpileModule(src, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    return { format: "module", source: out, shortCircuit: true };
  }
  if (url.endsWith(".json")) {
    return { format: "json", source: fs.readFileSync(fileURLToPath(url)), shortCircuit: true };
  }
  return next(url, ctx);
}
