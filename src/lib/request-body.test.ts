import { expect, it } from "vitest";

import { readLimited } from "./request-body";

const sent = (...parts: string[]) => new Request("http://x", {
  method: "POST", duplex: "half",
  body: new ReadableStream({
    start(stream) {
      for (const part of parts) stream.enqueue(new TextEncoder().encode(part));
      stream.close();
    },
  }),
} as RequestInit);

it("refuses a body over the limit, whatever length the sender states", async () => {
  await expect(readLimited(sent("abc", "def"), 6)).resolves.toBe("abcdef");
  await expect(readLimited(sent("abc", "defg"), 6)).resolves.toBeNull();
});
