/** Finding an app's endpoints in its source, and what a saved test is. No server code. */
export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type Method = (typeof METHODS)[number];
export type Route = { method: Method; path: string; file: string };
export type ApiTest = {
  name: string; method: Method; path: string; headers: Record<string, string>; body: string;
  expect: { status: number };
};

export const SOURCES = /(\.(ts|tsx|js|mjs|cjs|py|php)|(^|\/)(openapi|swagger)\.json)$/;
const MAX_ROUTES = 300;

const method = (name: string) => METHODS.find((m) => m === name.toUpperCase());

export function findRoutes(files: Record<string, string>): Route[] {
  const found = new Map<string, Route>();
  const add = (name: string, path: string, file: string) => {
    const known = method(name);
    const clean = `/${path}`.replace(/\/{2,}/g, "/");
    if (known) found.set(`${known} ${clean}`, { method: known, path: clean, file });
  };
  for (const [file, text] of Object.entries(files)) {
    if (/(^|\/)(node_modules|tests?|__tests__)\/|\.(test|spec)\./.test(file)) continue;
    if (/(openapi|swagger)\.json$/i.test(file)) {
      try {
        const { paths = {} } = JSON.parse(text) as { paths?: Record<string, object> };
        for (const [path, methods] of Object.entries(paths)) for (const name of Object.keys(methods)) add(name, path, file);
      } catch { /* Not JSON: nothing to read. */ }
      continue;
    }
    // Next.js: the folder is the path. Groups in brackets are not part of it.
    const app = /(?:^|\/)app\/(.*?)\/?route\.[tj]sx?$/.exec(file);
    if (app) {
      const path = app[1].split("/").filter((part) => !/^[(@]/.test(part)).join("/");
      for (const [, name] of text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) add(name, path, file);
      continue;
    }
    const pages = /(?:^|\/)pages\/(api\/.*?)(?:\/index)?\.[tj]sx?$/.exec(file);
    if (pages) {
      add("GET", pages[1], file);
      continue;
    }
    if (file.endsWith(".php")) {
      const prefix = /(^|\/)routes\/api\.php$/.test(file) ? "api/" : "";
      for (const [, name, path] of text.matchAll(/Route::(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/g)) add(name, prefix + path, file);
      continue;
    }
    if (file.endsWith(".py")) {
      for (const [, name, path] of text.matchAll(/@\w+\.(get|post|put|patch|delete)\(\s*["'](\/[^"']*)["']/g)) add(name, path, file);
      for (const [, path, names] of text.matchAll(/@\w+\.route\(\s*["'](\/[^"']*)["'](?:[^)]*?methods\s*=\s*[[(]([^\])]*))?/g)) {
        for (const name of names?.match(/\w+/g) ?? ["GET"]) add(name, path, file);
      }
      continue;
    }
    for (const [, name, path] of text.matchAll(/\b(?:app|router|server|api|fastify)\.(get|post|put|patch|delete)\(\s*["'`](\/[^"'`$]*)["'`]/g)) add(name, path, file);
  }
  return [...found.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)).slice(0, MAX_ROUTES);
}

export const TESTS_FILE = "tests/api-tests.json";
export const RUNNER_FILE = "tests/api.test.mjs";
/** Runs the saved tests without Lungful. */
export const RUNNER = `// Run with: BASE_URL=http://localhost:3000 node --test tests/api.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const base = process.env.BASE_URL ?? "http://localhost:3000";
for (const t of JSON.parse(readFileSync(new URL("./api-tests.json", import.meta.url)))) {
  test(t.name, async () => {
    const response = await fetch(base + t.path, {
      method: t.method, headers: t.headers, body: t.method === "GET" ? undefined : t.body || undefined, redirect: "manual",
    });
    assert.equal(response.status, t.expect.status);
  });
}
`;
