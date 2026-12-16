import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import TonightDinnerSample from "@/components/landing/TonightDinner";
import { PLANNED_MEAL, SWAP_OPTIONS, groceryChanges } from "@/components/landing/sampleSwap";

afterEach(cleanup);
const openChange = () => fireEvent.click(screen.getByRole("button", { name: "Swap tonight's dinner" }));
const card = () => screen.getByText("Tonight's dinner").parentElement!.parentElement!;

describe("homepage sample swap", () => {
  it("starts with tomato basil pasta on the card", () => {
    render(<TonightDinnerSample />);
    expect(within(card()).getByText("Tomato basil pasta")).toBeTruthy();
    expect(within(card()).getByText("25 min • Serves 4")).toBeTruthy();
  });

  it("the Change dinner pop-up lists the planned meal and three quicker dinners", () => {
    render(<TonightDinnerSample />);
    openChange();
    const dialog = screen.getByRole("dialog", { name: "Change dinner" });
    expect(within(dialog).getByText("Sample week · Wednesday")).toBeTruthy();
    expect(within(dialog).getByText("Practice ran late? Swap tonight's dinner for something quicker. The rest of your week stays put.")).toBeTruthy();
    for (const [name, detail] of [["Grilled cheese & soup", "15 min · Cook"], ["Chicken quesadillas", "20 min · Cook"], ["Black bean tacos", "20 min · Cook"]]) {
      expect(within(within(dialog).getByRole("button", { name: `Swap for ${name}` })).getByText(detail)).toBeTruthy();
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep tomato basil pasta" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(card()).getByText("Tomato basil pasta")).toBeTruthy();
  });

  it("picking grilled cheese updates the card and shows what the grocery list trades", () => {
    render(<TonightDinnerSample />);
    openChange();
    fireEvent.click(screen.getByRole("button", { name: "Swap for Grilled cheese & soup" }));
    expect(within(card()).getByText("Grilled cheese & soup")).toBeTruthy();
    expect(within(card()).getByText("15 min • Serves 4")).toBeTruthy();
    expect(within(card()).queryByText("Tomato basil pasta")).toBeNull();

    const dialog = screen.getByRole("dialog", { name: "Grilled cheese tonight." });
    expect(within(dialog).getByText("Sample week updated")).toBeTruthy();
    const table = within(dialog).getByRole("table", { name: "Grocery list" });
    for (const removed of ["Rigatoni 1 lb", "Fresh basil 1 bunch"]) {
      expect(within(table).getByText(removed).tagName).toBe("S");
    }
    for (const added of ["Sourdough bread 1 loaf", "Cheddar 8 oz", "Tomato soup 2 cartons"]) {
      expect(within(table).getByText(added).tagName).toBe("TD");
    }
    expect(dialog.textContent).not.toMatch(/more change/i);
  });

  it("Undo puts the pasta back on the card", () => {
    render(<TonightDinnerSample />);
    openChange();
    fireEvent.click(screen.getByRole("button", { name: "Swap for Grilled cheese & soup" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(card()).getByText("Tomato basil pasta")).toBeTruthy();
    expect(within(card()).getByText("25 min • Serves 4")).toBeTruthy();
  });

  it.each([["Chicken quesadillas", "Quesadillas tonight."], ["Black bean tacos", "Tacos tonight."]])("%s gets its own title and its own added rows", (name, title) => {
    render(<TonightDinnerSample />);
    openChange();
    fireEvent.click(screen.getByRole("button", { name: `Swap for ${name}` }));
    const dialog = screen.getByRole("dialog", { name: title });
    const option = SWAP_OPTIONS.find((meal) => meal.name === name)!;
    for (const item of option.ingredients) expect(within(dialog).getByText(`${item.name} ${item.quantity}`)).toBeTruthy();
    expect(within(dialog).queryByText("Sourdough bread 1 loaf")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(within(card()).getByText(name)).toBeTruthy();
  });

  it("a swap replaces the meal: the old meal's ingredients leave and the new meal's arrive, nothing shared", () => {
    for (const option of SWAP_OPTIONS) {
      const { removed, added } = groceryChanges(PLANNED_MEAL, option);
      expect(removed).toEqual(PLANNED_MEAL.ingredients);
      expect(added).toEqual(option.ingredients);
      expect(added.filter((item) => removed.some((old) => old.name === item.name))).toEqual([]);
    }
  });
});
