import { expect, test } from "vitest";

import { findRoutes } from "./rules";

test("finds endpoints in several frameworks", () => {
  const routes = findRoutes({
    "src/app/api/(x)/users/[id]/route.ts": "export async function GET() {}\nexport const DELETE = x;",
    "server.js": "app.post('/login', f)",
    "routes/api.php": "Route::get('/items', X::class);",
    "main.py": '@app.route("/a", methods=["GET", "POST"])',
    "server.test.js": "app.get('/nope', f)",
  });
  expect(routes.map((r) => `${r.method} ${r.path}`)).toEqual([
    "GET /a", "POST /a", "GET /api/items", "DELETE /api/users/[id]", "GET /api/users/[id]", "POST /login",
  ]);
});
