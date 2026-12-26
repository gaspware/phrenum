/** The body as text, or null once it is over `max` bytes. Counts what arrives: a sender need not state a length. */
export async function readLimited(request: Request, max: number) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
