import { describe, expect, it } from "vitest";
import { pickText } from "./types";

describe("pickText", () => {
  it("text falls back to the other language", () => {
    expect(pickText("hei", "hello", "no")).toBe("hei");
    expect(pickText(null, "hello", "no")).toBe("hello");
    expect(pickText("hei", "  ", "en")).toBe("hei");
    expect(pickText(null, null, "en")).toBe("");
  });
});
