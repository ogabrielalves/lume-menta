import { describe, expect, it } from "vitest";
import { addTag, getTagTone, normalizeTag, removeTag } from "./tags";

describe("tags", () => {
  it("normalizes spaces", () => {
    expect(normalizeTag("  a   b ")).toBe("a b");
  });

  it("adds new tags and ignores empty or duplicated ones", () => {
    expect(addTag(["Produção"], "Staging")).toEqual(["Produção", "Staging"]);
    expect(addTag(["Produção"], "produção")).toEqual(["Produção"]);
    expect(addTag(["Produção"], "   ")).toEqual(["Produção"]);
  });

  it("removes a tag", () => {
    expect(removeTag(["a", "b"], "a")).toEqual(["b"]);
  });

  it("picks a tone for known tags", () => {
    expect(getTagTone("Produção")).toBe("danger");
    expect(getTagTone("Desenvolvimento")).toBe("sky");
    expect(getTagTone("Outra")).toBe("neutral");
  });
});
