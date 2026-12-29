import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import type { Db } from "@/db";
import * as schema from "@/db/schema";
import type { ModelClient, ModelResponse } from "@/lib/agents/client";
import { saveModelKey } from "@/lib/agents/keys";
import { listPlans } from "@/lib/plans";
import { planProblem, planSteps } from "@/lib/plans/rules";
import { describesApp } from "@/lib/start-box";

import { getStudio, makePage, proposeLooks, saveStudio, styleFacts, writeIdea } from "./index";
import { designNotes, mockupDocument, parseDesign } from "./rules";

let db: Db;
let project: typeof schema.projects.$inferSelect;

beforeAll(async () => {
  process.env.APP_ENCRYPTION_KEY = "0".repeat(64);
  const local = drizzle(new PGlite(), { schema, casing: "snake_case" });
  await migrate(local, { migrationsFolder: "drizzle" });
  db = local as unknown as Db;
  const [user] = await db.insert(schema.users).values({ login: "ada", role: "owner" }).returning();
  [project] = await db.insert(schema.projects)
    .values({ userId: user.id, repository: "ada/shop", baseBranch: "main", workingBranch: "work" }).returning();
  for (const provider of ["anthropic", "openai", "openrouter"] as const) await saveModelKey(db, user.id, provider, "key");
});

const says = (text: string): ModelClient => async () => ({ text, usage: {}, messages: [], toolCalls: [] }) as unknown as ModelResponse;
const look = {
  name: "Calm", colors: {
    background: "#ffffff", surface: "#f4f4f5", text: "#111111", muted: "#555555",
    primary: "#0055aa", onPrimary: "#ffffff", accent: "#aa5500",
  },
  headingFont: 'x";}</style>', bodyFont: "Georgia", radius: 99,
};

describe("design tab", () => {
  it("keeps only values that are safe in a style sheet", () => {
    expect(parseDesign(look)).toMatchObject({ headingFont: "system-ui", bodyFont: "Georgia", radius: 32 });
    expect(parseDesign({ ...look, colors: { ...look.colors, text: "red;}" } })).toBeNull();
    expect(designNotes(undefined)).toBeUndefined();
  });

  it("escapes screen names", () => {
    expect(mockupDocument([{ name: 'a"<', html: "<p>x</p>" }], undefined, "n")).toContain('data-screen="a&quot;&lt;"');
  });

  it("saves the spec and tasks as a plan, and keeps the other parts", async () => {
    await saveStudio(db, project.id, { design: parseDesign(look)! });
    const idea = await writeIdea(db, project, "A shop", [], "en", says(
      'Here: {"title":"Shop","spec":"Sells things.","tasks":["List things","Buy"],"screens":[{"name":"Home","html":"<h1>Shop</h1>"}]}',
    ));
    const [plan] = await listPlans(db, project.id);
    expect(plan.id).toBe(idea.planId);
    expect(planSteps(plan.content)).toHaveLength(2);
    expect(planProblem(plan.title, plan.content)).toBeUndefined();
    await proposeLooks(db, project, "", "en", says(JSON.stringify({ looks: [look] })));
    expect(await getStudio(db, project.id)).toMatchObject({ design: { name: "Calm" }, looks: [{ name: "Calm" }], idea: { title: "Shop" } });
    const [row] = await db.select().from(schema.runs).where(eq(schema.runs.projectId, project.id));
    expect(row.status).toBe("done");
  });

  it("makes a page from an address, read through the given reader", async () => {
    const read = async (address: string) => ({
      url: new URL(address), type: "text/html",
      body: address.endsWith(".css") ? "a{color:#abcdef}" : '<link rel="stylesheet" href="/a.css"><h1>Hi</h1>',
    });
    const page = await makePage(db, project, { address: "example.com", images: [] }, "en",
      says("```html\n<!doctype html><html><title>My Page</title></html>\n```"), read);
    expect(page).toEqual({ name: "my-page", html: "<!doctype html><html><title>My Page</title></html>" });
  });

  it("refuses addresses the guard blocks", async () => {
    await expect(makePage(db, project, { address: "http://127.0.0.1/", images: [] }, "en", says("")))
      .rejects.toThrow();
  });

  it("finds colours and fonts", () => {
    expect(styleFacts("a{color:#FFF;font-family: Georgia, serif}b{color:#fff}")).toBe("Colours: #fff\nFonts: georgia, serif");
  });

  it("notices a description of a new app", () => {
    expect(describesApp("Can you make me a recipe app for my family")).toBe(true);
    expect(describesApp("Lag en nettside for klubben")).toBe(true);
    expect(describesApp("Make the app faster")).toBe(false);
    expect(describesApp("Build the plan")).toBe(false);
  });
});
