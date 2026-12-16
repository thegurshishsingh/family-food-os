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

  it("the information answer says data is never sold and links to the privacy policy", () => {
    const faq = FAQS[9];
    expect(faq.answer).toBe("Only to plan your family's dinners and build your grocery list. Your family's data is never sold.");
    expect(faq.privacyLink).toBe(true);
    expect(readFileSync("src/components/landing/FAQSection.tsx", "utf8")).toContain('to="/privacy"');
  });
});
