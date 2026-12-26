import { describe, expect, test } from "vitest";

import { checkSite, parsePage } from "@/lib/launch";

import { pagePath, suggest } from "./index";

describe("page paths", () => {
  test("drop queries, ids, addresses and tokens", () => {
    expect(pagePath("/users/42/reset/abcDEF1234567890xyz?t=1#x")).toBe("/users/:id/reset/:id");
    expect(pagePath("/u/a%40b.no")).toBe("/u/:id");
    expect(pagePath("javascript:alert(1)")).toBe("/");
  });
});

test("suggestions need enough visits", () => {
  const facts = { views: 5, visits: 5, thisWeek: 5, lastWeek: 0, errors: 0, sources: [], devices: [["phone", 5]] as [string, number][] };
  expect(suggest(facts)).toEqual([]);
  expect(suggest({ ...facts, views: 100, visits: 50, devices: [["phone", 40]] })).toHaveLength(1);
});

describe("launch check", () => {
  test("reads the head and ignores comments", () => {
    const page = parsePage(`<html lang="nb"><head><!-- <meta name="description" content="no"> --><title>A &amp; B</title><meta property='og:image' content="/s.png"><link rel="shortcut icon" href="/i.ico">`);
    expect(page).toMatchObject({ title: "A & B", description: "", image: "/s.png", favicon: true, language: true });
  });

  test("an app's page served for every address is not a robots.txt", async () => {
    const send = (async () => new Response("<title>x</title>", { headers: { "content-type": "text/html" } })) as typeof fetch;
    const { checks } = await checkSite("https://example.com/", send);
    expect(checks).toMatchObject({ https: true, title: true, robots: false, sitemap: false });
  });
});
