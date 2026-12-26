/** What hands-free talking reads aloud, and the few words that steer it. */

export const MAX_SPOKEN = 600;

/** A reply as it should sound: no code, links as their words, cut at a sentence. */
export function spoken(markdown: string, codeNote: string, restNote: string) {
  const text = markdown
    .replace(/```[\s\S]*?(```|$)/g, ` ${codeNote} `)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*`|]+|__/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= MAX_SPOKEN) return text;
  const cut = text.slice(0, MAX_SPOKEN);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return `${end > 0 ? cut.slice(0, end + 1) : cut} ${restNote}`;
}

const COMMANDS = {
  stop: ["stop", "stop the run", "stopp", "stopp kjøringen"],
  cancel: ["cancel", "never mind", "avbryt", "glem det"],
  end: ["goodbye", "end conversation", "ha det", "avslutt samtalen"],
} as const;

/** Only a whole sentence counts: "stop the server from crashing" is a message. */
export function voiceCommand(heard: string) {
  const said = heard.toLowerCase().replace(/[.!?,]/g, "").trim();
  return (Object.keys(COMMANDS) as (keyof typeof COMMANDS)[]).find((key) => (COMMANDS[key] as readonly string[]).includes(said));
}
