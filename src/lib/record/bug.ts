/** A screen recording, reduced to what a model can read: a few pictures and the words said. Safe in the browser. */
export type Said = { at: number; text: string };

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** At most `count` of the frames, spread evenly, always with the first and the last. */
export function spread<T>(frames: T[], count: number): T[] {
  if (frames.length <= count) return frames;
  if (count < 2) return count === 1 ? frames.slice(-1) : [];
  return Array.from({ length: count }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (count - 1))]);
}

/** Whether two small grey copies of the screen differ enough to keep the new one. */
export function differs(a: ArrayLike<number>, b: ArrayLike<number>) {
  let changed = 0;
  for (let i = 0; i < b.length; i++) if (Math.abs(a[i] - b[i]) > 16) changed++;
  return changed > b.length / 200;
}

/** The message for /debug. `times` are those of the pictures, in order. */
export function bugReport(seconds: number, said: Said[], times: number[]) {
  return [
    `I recorded a bug on my screen (${clock(seconds)}). Work out the steps I took and the cause.`,
    times.length && `The attached pictures show the screen, in order, at ${times.map(clock).join(", ")}. Show them to the helpers.`,
    said.length
      ? `What I said while recording, written down by the browser:\n${said.map(({ at, text }) => `[${clock(at)}] ${text}`).join("\n")}`
      : "What goes wrong: ",
  ].filter(Boolean).join("\n\n");
}
