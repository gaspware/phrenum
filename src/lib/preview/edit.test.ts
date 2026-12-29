import { describe, expect, it } from "vitest";

import { appendRule, changedStyles, cssRule, readEditable, replaceAt, stylesheets } from "./edit";

describe("editing on the page", () => {
  it("refuses selectors and values that would break out of a rule", () => {
    const styles = { color: "#112233", padding: "1px; } body {", margin: "4px" };
    expect(readEditable({ selector: "main > p.md\\:flex:nth-of-type(2)", styles })?.styles).toEqual({ color: "#112233", margin: "4px" });
    for (const selector of ["p { } body", "p, body", 'a[href="x"]', "p /* x", "p;"]) expect(readEditable({ selector })).toBeNull();
  });

  it("writes only what changed", () => {
    const changed = changedStyles({ color: "#000000", margin: "0px" }, { color: "#ff0000", margin: "0px" });
    expect(appendRule("a {}\n", cssRule("#title", changed))).toBe(
      "a {}\n\n/* Edited in the Phrenum preview */\n#title {\n  color: #ff0000 !important;\n}\n",
    );
  });

  it("replaces text where it was found, unless that would change the code", () => {
    expect(replaceAt('x\n<p>Hi there</p>', 2, 3, "Hi there", "Hello")).toBe("x\n<p>Hello</p>");
    expect(replaceAt('t("Hi")', 1, 3, "Hi", 'a "b"')).toBeNull();
    expect(replaceAt("<p>Hi</p>", 1, 3, "Hi", "{secret}")).toBeNull();
    expect(replaceAt("<p>Yo</p>", 1, 3, "Hi", "Hello")).toBeNull();
  });

  it("puts the main stylesheet first", () => {
    expect(stylesheets(["a.css", "src/app/globals.css", "x.module.css", "dist/b.css", "y.ts"])).toEqual(["src/app/globals.css", "a.css"]);
  });
});
