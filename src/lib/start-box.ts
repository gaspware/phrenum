/**
 * What the start box picks for a message typed without a command. Plain rules, so that the pick costs no
 * model call and is on screen before the message is sent. English and Norwegian. Safe in the browser.
 */
import type { Mode } from "@/lib/commands";

// `\b` does not end a word after æ, ø or å.
const starts = (words: string) => new RegExp(`^(?:${words})(?![\\p{L}\\p{N}_])`, "u");
const has = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words})(?![\\p{L}\\p{N}_])`, "u");

const POLITE = /^(?:(?:please|pls|can you|could you|would you|will you|can we|could we|kan du|kan vi|vennligst)\s+(?:please\s+)?)+/;
const PLAN = starts(
  "plan|(?:make|write|draft|create|give me) (?:a|the) plan|how (?:should|would) (?:we|i|you)|lag en plan|planlegg|hvordan (?:bør|skal) (?:vi|jeg|du)",
);
const PLAN_FIRST = has("plan (?:it )?first|before (?:you )?chang(?:e|ing) anything|planlegg først");
const BUILD = starts(
  "add|allow|build|bump|change|clean|connect|convert|create|delete|deploy|disable|enable|finish|fix|hide|implement|improve|install|" +
  "let|make|merge|migrate|move|refactor|remove|rename|replace|run|set|show(?! me)|support|translate|update|upgrade|use|write|" +
  "legg|lag|bygg|endre|fiks|fjern|flytt|gjør|kjør|oppdater|rett|skriv|slett",
);
const ASKS_FIX = has("fix(?! (?:is|was))|repair|solve|fiks|rett opp");
const BROKEN = has(
  "(?:does(?:n't|n’t| not)|is(?:n't|n’t| not)|stopped) work(?:ing)?|not working|(?:is|are) broken|does nothing|nothing happens|" +
  "crash(?:es|ed|ing)?|throws|(?:i|we) (?:get|got|see) an? (?:\\w+ )?error|(?:keeps )?fail(?:s|ed|ing)|" +
  "virker ikke|fungerer ikke|krasj(?:er|et)?|ingenting skjer|får (?:en )?feil(?:melding)?|feiler",
);
const QUESTION = starts(
  "what|why|how|where|which|who|explain|describe|tell me|show me|hva|hvorfor|hvordan|hvor|hvilke[nt]?|hvem|forklar|beskriv|vis meg",
);
/** A longer message is a description of work, whatever its first word is. */
const SPEC = 600;

export function guessMode(message: string): Mode {
  const lower = message.trim().toLowerCase();
  const text = lower.replace(POLITE, "");
  if (!text) return "implement";
  if (PLAN.test(text) || PLAN_FIRST.test(text)) return "plan";
  if (BUILD.test(text) || text.length > SPEC) return "implement";
  if (BROKEN.test(text) && !ASKS_FIX.test(text)) return "debug";
  // "Can you … ?" about a verb not listed above is still a request.
  if (QUESTION.test(text) || (text.endsWith("?") && text === lower)) return "ask";
  return "implement";
}

const NEW_APP = new RegExp(
  "^(?:make|build|create|design|i want|i need|i(?:'|’)d like|lag|bygg|jeg vil ha|jeg trenger)(?![\\p{L}\\p{N}_])" +
  "(?: me| meg)? (?:a|an|en|et) (?:[\\p{L}\\p{N}-]+ ){0,3}" +
  "(?:app|website|web ?site|web ?app|game|dashboard|web ?shop|online store|nettside|nettsted|spill|nettbutikk)(?![\\p{L}\\p{N}_-])", "u",
);
/** Whether a message asks for a whole new app, which the design tab can plan with questions and mockups. */
export const describesApp = (message: string) => NEW_APP.test(message.trim().toLowerCase().replace(POLITE, ""));
