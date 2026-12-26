/** What Lungful asks of each tracker: the open issues, and a comment on one. */
import { guardedFetch } from "@/lib/agents/guarded-fetch";
import { msg } from "@/lib/i18n";

import type { TrackerKind } from "./rules";

/** A message that is safe to show the user. */
export class TrackerError extends Error {}

export type Config = { token: string; site?: string; email?: string; key?: string };
export type Issue = { externalId: string; ref: string; title: string; body: string; url: string };
/** `complete` is false when there were more than were read. */
export type Issues = { issues: Issue[]; complete: boolean };

const LIMIT = 100;

async function json(send: typeof fetch, url: string, init: RequestInit = {}) {
  const response = await send(url, {
    ...init, signal: AbortSignal.timeout(15_000),
    headers: { accept: "application/json", "content-type": "application/json", ...init.headers },
  }).catch(() => null);
  if (!response) throw new TrackerError(msg("The tracker could not be reached."));
  if (!response.ok) {
    await response.body?.cancel();
    throw new TrackerError(response.status === 401 || response.status === 403
      ? msg("The tracker refused the credentials.") : msg(`The tracker answered ${response.status}.`));
  }
  return response.json();
}

/** The words of Jira's rich text document. */
export function plainText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { type, text, content } = node as { type?: string; text?: string; content?: unknown[] };
  if (text) return text;
  const inside = (content ?? []).map(plainText).join("");
  return type === "paragraph" || type === "heading" || type === "codeBlock" ? `${inside}\n` : inside;
}

type Client = {
  list: (config: Config, source: string, send: typeof fetch) => Promise<Issues>;
  comment: (config: Config, externalId: string, text: string, send: typeof fetch) => Promise<unknown>;
};

async function linear(config: Config, query: string, variables: object, send: typeof fetch) {
  const answer = await json(send, "https://api.linear.app/graphql", {
    method: "POST", headers: { authorization: config.token }, body: JSON.stringify({ query, variables }),
  });
  if (answer.errors || !answer.data) throw new TrackerError(msg("Linear could not answer. Check the team key and the API key."));
  return answer.data;
}

function jira(config: Config) {
  // Only Jira Cloud: the address is typed by a user and called from the server.
  if (!/^[a-z0-9-]+\.atlassian\.net$/.test(config.site ?? "")) {
    throw new TrackerError(msg("Write the site as example.atlassian.net."));
  }
  return {
    base: `https://${config.site}`,
    headers: { authorization: `Basic ${Buffer.from(`${config.email}:${config.token}`).toString("base64")}` },
  };
}

const trelloHeaders = (config: Config) =>
  ({ authorization: `OAuth oauth_consumer_key="${config.key}", oauth_token="${config.token}"` });
const TRELLO = "https://api.trello.com/1";

export const CLIENTS: Record<TrackerKind, Client> = {
  linear: {
    async list(config, team, send) {
      const { issues } = await linear(config,
        `query($team: String!) { issues(first: ${LIMIT}, filter: { team: { key: { eqIgnoreCase: $team } },
          state: { type: { nin: ["completed", "canceled"] } } })
          { nodes { id identifier title description url } pageInfo { hasNextPage } } }`, { team }, send);
      return {
        complete: !issues.pageInfo.hasNextPage,
        issues: issues.nodes.map((i: Record<string, string>) =>
          ({ externalId: i.id, ref: i.identifier, title: i.title, body: i.description ?? "", url: i.url })),
      };
    },
    comment: (config, issueId, body, send) => linear(config,
      "mutation($issueId: String!, $body: String!) { commentCreate(input: { issueId: $issueId, body: $body }) { success } }",
      { issueId, body }, send),
  },
  jira: {
    async list(config, project, send) {
      const { base, headers } = jira(config);
      if (!/^[A-Za-z][A-Za-z0-9_]{0,49}$/.test(project)) throw new TrackerError(msg("Write the project key, such as ABC."));
      const query = new URLSearchParams({
        jql: `project = "${project}" AND statusCategory != Done ORDER BY created DESC`,
        fields: "summary,description", maxResults: String(LIMIT),
      });
      const answer = await json(send, `${base}/rest/api/3/search/jql?${query}`, { headers });
      return {
        complete: !answer.nextPageToken,
        issues: (answer.issues ?? []).map((i: { id: string; key: string; fields: { summary: string; description: unknown } }) =>
          ({ externalId: i.id, ref: i.key, title: i.fields.summary, body: plainText(i.fields.description).trim(), url: `${base}/browse/${i.key}` })),
      };
    },
    comment(config, id, body, send) {
      const { base, headers } = jira(config);
      // Version 2 takes plain text.
      return json(send, `${base}/rest/api/2/issue/${encodeURIComponent(id)}/comment`, {
        method: "POST", headers, body: JSON.stringify({ body }),
      });
    },
  },
  trello: {
    async list(config, name, send) {
      const board = /^(?:https:\/\/trello\.com\/b\/)?([A-Za-z0-9]{8,24})(?:\/|$)/.exec(config.site ?? "")?.[1];
      if (!board) throw new TrackerError(msg("Paste the board's link from Trello."));
      const headers = trelloHeaders(config);
      const lists: { id: string; name: string }[] = await json(send, `${TRELLO}/boards/${board}/lists?fields=name`, { headers });
      const list = lists.find((l) => l.name.trim().toLowerCase() === name.trim().toLowerCase());
      if (!list) throw new TrackerError(msg("The board has no open list with that name."));
      const cards = await json(send, `${TRELLO}/lists/${encodeURIComponent(list.id)}/cards?fields=name,desc,url,idShort`, { headers });
      return {
        complete: cards.length <= LIMIT,
        issues: cards.slice(0, LIMIT).map((c: { id: string; idShort: number; name: string; desc: string; url: string }) =>
          ({ externalId: c.id, ref: `#${c.idShort}`, title: c.name, body: c.desc, url: c.url })),
      };
    },
    comment: (config, card, text, send) => json(send, `${TRELLO}/cards/${encodeURIComponent(card)}/actions/comments`, {
      method: "POST", headers: trelloHeaders(config), body: JSON.stringify({ text }),
    }),
  },
};

export const defaultSend = guardedFetch;
