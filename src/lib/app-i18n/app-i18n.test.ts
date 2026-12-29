import { expect, test } from "vitest";

import { addStrings, catalogs, looseText, missing, parseStrings } from "./rules";

test("groups files by set and finds what is missing", () => {
  const [web, android] = [
    catalogs({ "public/locales/en/common.json": '{"a":{"b":"Hi {name}"},"c":"Bye"}', "public/locales/nb/common.json": '{"c":"Ha det"}' }),
    catalogs({ "app/res/values/strings.xml": '<resources><string name="ok">OK</string></resources>' }),
  ].map((found) => found[0]);
  expect(web.id).toBe("public/locales/{lang}/common.json");
  expect(missing(web, "nb")).toEqual(['["a","b"]']);
  expect(android).toMatchObject({ source: "default", id: "app/res/values-{lang}/strings.xml" });
});

test("adds translations without losing what is there", () => {
  expect(parseStrings("json", addStrings("json", '{\n  "c": "Ha det"\n}', { '["a","b"]': "Hei" }))).toEqual({ '["c"]': "Ha det", '["a","b"]': "Hei" });
  expect(addStrings("xml", "", { '["ok"]': "it's" })).toContain(`<string name="ok">it\\'s</string>`);
  expect(looseText({ "a.tsx": "<button>Save changes</button>" })).toEqual([{ file: "a.tsx", line: 1, text: "Save changes" }]);
});
