import { describe, it, expect } from "vitest";
import { buildGroceriesAfterReplace } from "../../supabase/functions/_shared/groceryBuilder";

const cook = (...names: string[]) => ({
  meal_mode: "cook",
  ingredients: names.map((name) => ({ name, quantity: "1", unit: "lb" })),
});
const names = (rows: { item_name: string }[]) => rows.map((r) => r.item_name.toLowerCase());

describe("groceries after replacing the rest of the week", () => {
  it("keeps the ingredients of today's kept dinner on the list", () => {
    const list = names(buildGroceriesAfterReplace([cook("ground beef")], [cook("salmon")]));
    expect(list).toContain("ground beef");
    expect(list).toContain("salmon");
  });

  it("does not add back a kept-day item the family already ticked", () => {
    const list = names(buildGroceriesAfterReplace([cook("ground beef")], [cook("salmon")], ["Ground beef"]));
    expect(list).not.toContain("ground beef");
    expect(list).toContain("salmon");
  });

  it("still lists a ticked item when a new dinner needs it too", () => {
    const list = names(buildGroceriesAfterReplace([cook("ground beef")], [cook("ground beef")], ["Ground beef"]));
    expect(list).toContain("ground beef");
  });
});
