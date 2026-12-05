import { describe, expect, it } from "vitest";
import { getNextSort } from "./tableSort";

describe("getNextSort", () => {
  it("starts ascending, then descending, then clears", () => {
    const ascending = getNextSort(null, "id");
    const descending = getNextSort(ascending, "id");

    expect(ascending).toEqual({ column: "id", isDescending: false });
    expect(descending).toEqual({ column: "id", isDescending: true });
    expect(getNextSort(descending, "id")).toBeNull();
  });

  it("restarts ascending when another column is chosen", () => {
    const current = { column: "id", isDescending: true };

    expect(getNextSort(current, "name")).toEqual({ column: "name", isDescending: false });
  });
});
