import { describe, expect, it } from "vitest";
import { typingSteps } from "./typing";

describe("typingSteps", () => {
  it("types each name, holds it, clears it, then types the last and stops", () => {
    expect(typingSteps(["Leh"], "Puri", false)).toEqual(
      ["L", "Le", "Leh", "Leh", "Leh", "Leh", "Leh", "", "P", "Pu", "Pur", "Puri"],
    );
  });

  it("stops early when a name in the list is the last one", () => {
    expect(typingSteps(["Leh", "Puri", "Goa"], "Puri", false).at(-1)).toBe("Puri");
    expect(typingSteps(["Leh", "Puri", "Goa"], "Puri", false)).not.toContain("G");
  });

  it("types only the new name, from a cleared prompt, when a town is picked later", () => {
    expect(typingSteps(["Leh"], "Goa", true)).toEqual(["", "G", "Go", "Goa"]);
  });
});
