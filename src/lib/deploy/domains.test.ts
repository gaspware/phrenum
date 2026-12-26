import { describe, expect, it } from "vitest";

import { checkDomain, parseDomain, type Lookups } from "./domains";

const look = (addresses: Record<string, string[]>): Lookups => ({
  addresses: async (host) => addresses[host] ?? [],
  certificate: async () => ({ ok: true, until: "Jan 1 2030" }),
});

describe("domains", () => {
  it("reads a domain from what was typed", () => {
    expect(parseDomain(" https://App.Example.com/x ")).toBe("app.example.com");
    for (const bad of ["localhost", "10.0.0.1", "a b.com", "-a.com"]) expect(parseDomain(bad)).toBeNull();
  });

  it("says which record is needed and whether DNS leads to the server", async () => {
    const server = { "example.com": ["93.184.216.34"], "host.net": ["93.184.216.34"] };
    const ok = await checkDomain("example.com", "host.net", look(server));
    expect(ok).toMatchObject({ dns: "ok", records: [{ type: "A", value: "93.184.216.34" }], https: { ok: true } });
    const sub = await checkDomain("app.example.com", "host.net", look(server));
    expect(sub).toMatchObject({ dns: "missing", records: [{ type: "CNAME", value: "host.net" }], https: null });
  });

  it("never connects to a private address", async () => {
    const found = await checkDomain("evil.example.com", "host.net", look({ "evil.example.com": ["127.0.0.1"], "host.net": ["93.184.216.34"] }));
    expect(found).toMatchObject({ dns: "elsewhere", https: null });
  });
});
