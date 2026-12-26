/**
 * Visitor statistics for the user's apps: daily counts and nothing else, so there is no one to
 * identify. The key sits in the app's page, so everything here may be made up by a stranger.
 */
import { and, eq, gte, lt, sql } from "drizzle-orm";

import type { Db } from "@/db";
import { reports, visitCounts } from "@/db/schema";
import { msg } from "@/lib/i18n";

export const DAYS = 30;
const KEPT_DAYS = 90;
/** Different pages or sources counted per project and day; the rest go together. */
export const MAX_VALUES = 100;
export const OTHER = "(other)";

type Kind = typeof visitCounts.$inferSelect.kind;

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const daysAgo = (now: Date, days: number) => dayOf(now.getTime() - days * 86_400_000);
const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, max) : "");

/** A page's path without what may name a person or be a secret: ids, addresses and long tokens. */
export function pagePath(value: unknown) {
  const path = clean(value, 300).split(/[?#]/)[0];
  if (!path.startsWith("/")) return "/";
  return path.split("/").map((part) => (
    /^\d+$/.test(part) || /@|%40/.test(part) || (part.length >= 16 && /\d/.test(part)) || part.length > 40 ? ":id" : part
  )).join("/").slice(0, 120);
}

const HOST = /^[a-z0-9.-]{1,80}(:\d{1,5})?$/i;

export async function recordVisit(db: Db, projectId: string, body: Record<string, unknown>, now = new Date()) {
  const day = dayOf(now.getTime());
  const width = typeof body.width === "number" ? body.width : 0;
  const source = clean(body.source, 90).toLowerCase();
  // A visit is a page view that did not come from the app itself.
  const entry = body.inside !== true;
  const add = async (kind: Kind, value: string) => {
    const same = and(eq(visitCounts.projectId, projectId), eq(visitCounts.day, day), eq(visitCounts.kind, kind));
    const up = () => db.update(visitCounts).set({ count: sql`${visitCounts.count} + 1` })
      .where(and(same, eq(visitCounts.value, value))).returning({ count: visitCounts.count });
    if ((await up()).length) return false;
    if (value && (await db.$count(visitCounts, same)) >= MAX_VALUES) value = OTHER;
    await db.insert(visitCounts).values({ projectId, day, kind, value }).onConflictDoUpdate({
      target: [visitCounts.projectId, visitCounts.day, visitCounts.kind, visitCounts.value],
      set: { count: sql`${visitCounts.count} + 1` },
    });
    return true;
  };
  // Old days go when a new one starts.
  if (await add("view", "")) {
    await db.delete(visitCounts).where(and(eq(visitCounts.projectId, projectId), lt(visitCounts.day, daysAgo(now, KEPT_DAYS))));
  }
  await add("page", pagePath(body.path));
  if (!entry) return;
  await add("visit", "");
  await add("source", HOST.test(source) ? source : "");
  await add("device", width > 0 && width < 768 ? "phone" : width > 0 && width < 1100 ? "tablet" : "computer");
}

export async function readInsights(db: Db, projectId: string, now = new Date()) {
  const rows = await db.select().from(visitCounts)
    .where(and(eq(visitCounts.projectId, projectId), gte(visitCounts.day, daysAgo(now, DAYS - 1))));
  const total = (kind: Kind, from = "", to = "9999") => rows
    .filter((r) => r.kind === kind && r.day >= from && r.day < to).reduce((sum, r) => sum + r.count, 0);
  const top = (kind: Kind) => {
    const by = new Map<string, number>();
    for (const r of rows) if (r.kind === kind) by.set(r.value, (by.get(r.value) ?? 0) + r.count);
    return [...by].sort((a, b) => b[1] - a[1]).slice(0, 8);
  };
  const week = daysAgo(now, 6);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = daysAgo(now, DAYS - 1 - i);
    return [day, total("view", day, `${day}~`)] as const;
  });
  const errors = await db.$count(reports, and(
    eq(reports.projectId, projectId), eq(reports.kind, "error"), sql`${reports.status} <> 'dismissed'`,
    gte(reports.lastSeenAt, new Date(now.getTime() - 7 * 86_400_000)),
  ));
  const found = {
    views: total("view"), visits: total("visit"), days,
    pages: top("page"), sources: top("source"), devices: top("device"),
  };
  return {
    ...found,
    suggestions: suggest({
      ...found, errors, thisWeek: total("visit", week), lastWeek: total("visit", daysAgo(now, 13), week),
    }),
  };
}

type Facts = {
  views: number; visits: number; thisWeek: number; lastWeek: number; errors: number;
  sources: [string, number][]; devices: [string, number][];
};

/** Plain rules, so that nothing a stranger sent reaches a model. */
export function suggest({ views, visits, thisWeek, lastWeek, errors, sources, devices }: Facts) {
  const out: string[] = [];
  if (errors) out.push(msg("The app reported errors this week. Fix those first; they are under Reports."));
  if (visits < 20) return out;
  const share = (list: [string, number][], name: string) => (list.find(([n]) => n === name)?.[1] ?? 0) / visits;
  if (share(devices, "phone") >= 0.5) out.push(msg("Most visitors use a phone. Try the app at phone size before each release."));
  if (share(sources, "") >= 0.8) out.push(msg("Few people arrive from links. The launch kit under Ship helps the app show up and look good when shared."));
  if (views / visits < 1.2) out.push(msg("Most visitors see one page. Make the next step on the first page clearer."));
  if (lastWeek >= 20 && thisWeek < lastWeek / 2) out.push(msg("Visits more than halved since last week. Check that the app works and that links to it still do."));
  return out;
}
