import { getDb } from "@/db";
import { clientAddress, mayTry } from "@/lib/auth/rate-limit";
import { recordVisit } from "@/lib/insights";
import { findKey } from "@/lib/reports";

/** Public: a page view in one of the user's apps. The address limits the sender and is not kept. */
const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };
const answer = (status: number) => new Response(null, { status, headers });
const MAX_BODY = 2_000;

export function OPTIONS() {
  return answer(204);
}

export async function POST(request: Request) {
  const address = clientAddress(request.headers);
  if (address && !mayTry(`visit-from:${address}`, 300)) return answer(429);
  // Refused by its stated size before it is read.
  if (!(Number(request.headers.get("content-length")) <= MAX_BODY)) return answer(413);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return answer(400);
  const db = getDb();
  const key = await findKey(db, body.key);
  if (!key) return answer(401);
  if (!mayTry(`visit:${key.id}`, 20_000)) return answer(429);
  await recordVisit(db, key.projectId, body);
  return answer(202);
}
