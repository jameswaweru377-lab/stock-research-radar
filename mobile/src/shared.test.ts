import {existsSync, readdirSync, readFileSync} from "node:fs";
import {dirname, join, relative, resolve} from "node:path";
import ts from "typescript";
import {expect, it} from "vitest";

const app = resolve(import.meta.dirname, ".."), lib = resolve(app, "../src/lib");
const banned = new Set(["window", "document", "localStorage", "sessionStorage", "process"]);

/** Runtime imports only: type imports are erased, so they may point anywhere. */
function inspect(path: string, source: string) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true), imports: string[] = [], problems: string[] = [];
  // A file may use one of these words for its own variable.
  const own = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause, named = clause?.namedBindings;
      const typeOnly = clause?.isTypeOnly || (clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every(item => item.isTypeOnly));
      if (!typeOnly) imports.push((node.moduleSpecifier as ts.StringLiteral).text);
      return;
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) imports.push((node.moduleSpecifier as ts.StringLiteral).text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) imports.push(node.arguments[0].text);
    if ((ts.isParameter(node) || ts.isVariableDeclaration(node)) && ts.isIdentifier(node.name)) own.add(node.name.text);
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && banned.has(node.text) && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) && !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)) problems.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return {imports, problems: problems.filter(name => !own.has(name))};
}
function locate(from: string, name: string) {
  const base = name.startsWith("@radar/") ? join(lib, name.slice(7)) : name.startsWith("@/") ? resolve(app, "../src", name.slice(2)) : name.startsWith(".") ? resolve(dirname(from), name) : null;
  return base && [base, base + ".ts", base + ".tsx", join(base, "index.ts")].find(path => /\.tsx?$/.test(path) && existsSync(path));
}
function sharedProblems(starts: string[], read = (path: string) => readFileSync(path, "utf8")) {
  const queue = [...starts], seen = new Set<string>(), problems: string[] = [];
  for (let path = queue.pop(); path; path = queue.pop()) {
    if (seen.has(path)) continue;
    seen.add(path);
    const where = relative(lib, path), found = inspect(path, read(path));
    if (path.endsWith(".server.ts")) problems.push(where + ": server file");
    for (const name of found.problems) problems.push(where + ": " + name);
    for (const name of found.imports) {
      const next = locate(path, name);
      if (next) queue.push(next); else problems.push(where + ": imports " + name);
    }
  }
  return problems;
}
const files = (dir: string): string[] => readdirSync(dir, {withFileTypes: true}).flatMap(item => item.isDirectory() ? files(join(dir, item.name)) : /(?<!\.test)\.tsx?$/.test(item.name) ? [join(dir, item.name)] : []);

it("shares only website code that runs on a phone", () => {
  const starts = [...files(join(app, "src")), ...files(join(app, "app"))].flatMap(path => inspect(path, readFileSync(path, "utf8")).imports.filter(name => name.startsWith("@radar/")).map(name => {
    const found = locate(path, name);
    if (!found) throw new Error(`${relative(app, path)} imports a missing file: ${name}`);
    return found;
  }));
  expect(starts.length).toBeGreaterThan(0);
  expect(sharedProblems(starts)).toEqual([]);
});
it("notices website-only code", () => {
  const read = () => 'import {x} from "node:fs"; import type {Y} from "next/server"; const a = process.env.KEY, b = {window: 1}; localStorage.getItem("k");';
  expect(sharedProblems([join(lib, "example.server.ts")], read)).toEqual(["example.server.ts: server file", "example.server.ts: process", "example.server.ts: localStorage", "example.server.ts: imports node:fs"]);
});
