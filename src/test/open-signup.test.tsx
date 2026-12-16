import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { STUDY_CHANNELS, studyChannelTarget } from "@/config/study-channels";
import { realWeekProjectRedirect } from "@/config/launch";

vi.mock("@/pages/TheRealWeekProject", () => ({ default: () => <p>Study page</p> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import RealWeekProjectRoute from "@/pages/RealWeekProjectRoute";
import { accountCreatedProperties } from "@/lib/signupAttribution";

afterEach(cleanup);
const Where = () => { const l = useLocation(); return <p>at {l.pathname}{l.search}</p>; };
const renderStudyRoute = (open: boolean) => render(
  <MemoryRouter initialEntries={["/real-week-project?utm_source=facebook&utm_content=moms"]}>
    <Routes>
      <Route path="/" element={<Where />} />
      <Route path="/real-week-project" element={<RealWeekProjectRoute open={open} />} />
    </Routes>
  </MemoryRouter>,
);

describe("open sign-up: /go links", () => {
  it.each(Object.entries(STUDY_CHANNELS))("%s goes to the homepage with the same source, medium and content, campaign launch", (code, channel) => {
    const target = new URL(studyChannelTarget(code, "bedford-moms", true), "https://www.familyfoodos.com");
    expect(target.pathname).toBe("/");
    expect(Object.fromEntries(target.searchParams)).toEqual({
      utm_source: channel.source, utm_medium: channel.medium, utm_campaign: "launch", utm_content: "bedford-moms",
    });
  });
  it("unknown codes still work when open", () => {
    expect(studyChannelTarget("zz", null, true)).toBe("/?utm_source=other&utm_campaign=launch");
  });
  it("closed state still goes to the study page", () => {
    expect(studyChannelTarget("fb", null, false)).toContain("/real-week-project?");
  });
});

describe("open sign-up: /real-week-project", () => {
  it("redirects to the homepage and keeps the query string when open", () => {
    expect(realWeekProjectRedirect(true, "?utm_source=x")).toBe("/?utm_source=x");
    renderStudyRoute(true);
    expect(screen.getByText("at /?utm_source=facebook&utm_content=moms")).toBeTruthy();
  });
  it("shows the study page when closed", () => {
    expect(realWeekProjectRedirect(false, "?a=1")).toBeNull();
    renderStudyRoute(false);
    expect(screen.getByText("Study page")).toBeTruthy();
  });
});

describe("open sign-up: copy and attribution", () => {
  it("the final call to action no longer says 'No credit card needed'", () => {
    expect(readFileSync("src/components/landing/FinalCTA.tsx", "utf8")).not.toMatch(/no credit card/i);
  });
  it("saves all six first-touch fields with a new account, null when missing", () => {
    expect(accountCreatedProperties({ timestamp: 1, utm_source: "facebook", utm_medium: "group", utm_campaign: "launch", utm_content: "moms", landing_path: "/", referrer: "https://facebook.com/" }))
      .toEqual({ utm_source: "facebook", utm_medium: "group", utm_campaign: "launch", utm_content: "moms", landing_path: "/", referrer: "https://facebook.com/" });
    expect(accountCreatedProperties(null))
      .toEqual({ utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, landing_path: null, referrer: null });
  });
});
