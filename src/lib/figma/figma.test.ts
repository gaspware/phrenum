import { expect, test } from "vitest";

import { layoutOf, parseFigmaLink } from ".";

test("reads a link and describes a frame", () => {
  expect(parseFigmaLink("https://www.figma.com/design/AbC123/x?node-id=1-2")).toEqual({ key: "AbC123", node: "1:2" });
  expect(() => parseFigmaLink("https://evil.example/design/AbC123")).toThrow();
  expect(layoutOf({
    id: "1", name: "Home", type: "FRAME", absoluteBoundingBox: { x: 10, y: 10, width: 100, height: 50 },
    children: [{ id: "2", name: "t", type: "TEXT", characters: "Hi", fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 } }] }],
  })).toBe('frame "Home" 0,0 100x50\n  text "t" #ff0000 text "Hi"');
});
