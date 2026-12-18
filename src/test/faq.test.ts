import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FAQS } from "@/components/landing/FAQSection";

describe("homepage FAQs", () => {
  it("has 10 questions in the agreed order", () => {
    expect(FAQS.map((faq) => faq.question)).toEqual([
      "How does the weekly plan get created?",
      "What if I don't like a meal in the plan?",
      "What if our plans change midweek?",
      "How does the grocery list work?",
      "Do I need to download an app?",
      "Can I plan for different schedules each week?",
      "What happens after dinner?",
      "What happens at the end of the week?",
      "Is there a free version?",
      "How is my family's information used?",
    ]);
  });

  it("every answer is plain text, so the search listing picks it up", () => {
    for (const faq of FAQS) expect(typeof faq.answer).toBe("string");
    expect(readFileSync("src/pages/Landing.tsx", "utf8")).toContain("FAQS.map");
  });

  it("the midweek answer says where an uncooked dinner really goes", () => {
    expect(FAQS[2].answer).toBe("Swap any dinner for something quicker and your grocery list updates to match. If you end up ordering in or skipping a night you planned to cook, say so in that night's check-in and that dinner moves to your next cook night, or to next week if none is left, so the food you bought doesn't go to waste.");
  });

  it("the pricing answer includes tax with standard and founding rates", () => {
    expect(FAQS[8].answer).toContain("$7.99 a month or $59 a year, plus tax");
    expect(FAQS[8].answer).toContain("$4.99 a month or $39 a year, plus tax");
  });

  it("the information answer says data is never sold and links to the privacy policy", () => {
    const faq = FAQS[9];
    expect(faq.answer).toBe("To plan your family's dinners, build your grocery list, and send the reminders and emails you choose. Your family's data is never sold.");
    expect(faq.privacyLink).toBe(true);
    expect(readFileSync("src/components/landing/FAQSection.tsx", "utf8")).toContain('to="/privacy"');
  });
});
