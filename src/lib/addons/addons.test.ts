import { describe, expect, it } from "vitest";

import { ADDONS, addonTask } from "./catalog";

describe("add-on catalog", () => {
  const providers = ADDONS.flatMap((a) => a.providers);

  it("has unique provider ids and names every variable in its task", () => {
    expect(new Set(providers.map((p) => p.id)).size).toBe(providers.length);
    for (const provider of providers) {
      for (const { name } of provider.fields) expect(addonTask(provider)).toContain(name);
    }
  });
});
