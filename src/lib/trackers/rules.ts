import { msg } from "@/lib/i18n";

export const TRACKERS = { linear: "Linear", jira: "Jira", trello: "Trello" } as const;
export type TrackerKind = keyof typeof TRACKERS;

/** The fields each kind asks for. `source` says which issues to read. */
export const FIELDS: Record<TrackerKind, { name: "source" | "site" | "email" | "key" | "token"; label: string; secret?: boolean; hint?: string }[]> = {
  linear: [
    { name: "source", label: msg("Team key"), hint: "ENG" },
    { name: "token", label: msg("API key"), secret: true },
  ],
  jira: [
    { name: "site", label: msg("Site"), hint: "example.atlassian.net" },
    { name: "source", label: msg("Project key"), hint: "ABC" },
    { name: "email", label: msg("Account email") },
    { name: "token", label: msg("API token"), secret: true },
  ],
  trello: [
    { name: "site", label: msg("Board link"), hint: "https://trello.com/b/AbCd1234/name" },
    { name: "source", label: msg("List name"), hint: "To do" },
    { name: "key", label: msg("API key"), secret: true },
    { name: "token", label: msg("API token"), secret: true },
  ],
};
