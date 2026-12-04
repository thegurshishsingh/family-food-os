import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useHousehold } from "@/hooks/useHousehold";
import { createHouseholdIfMissing } from "@/lib/householdLoad";

const mocks = vi.hoisted(() => ({
  auth: { user: null as { id: string } | null, loading: true },
  from: vi.fn(), check: vi.fn(), prefs: vi.fn(), insert: vi.fn(), inserted: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
const household = { id: "fixture-household", owner_id: "fixture-owner", name: "Fixture", num_adults: 2, num_children: 1, child_age_bands: [] };
const values = { owner_id: household.owner_id, name: household.name, num_adults: 2, num_children: 1, child_age_bands: [] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth = { user: null, loading: true };
  mocks.check.mockResolvedValue({ data: household, error: null });
  mocks.prefs.mockResolvedValue({ data: null, error: null });
  mocks.inserted.mockResolvedValue({ data: household, error: null });
  const hh: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit"]) hh[method] = vi.fn(() => hh);
  hh.maybeSingle = mocks.check;
  hh.insert = mocks.insert.mockReturnValue(hh);
  hh.single = mocks.inserted;
  const prefs: Record<string, unknown> = {};
  prefs.select = vi.fn(() => prefs);
  prefs.eq = vi.fn(() => prefs);
  prefs.maybeSingle = mocks.prefs;
  mocks.from.mockImplementation((table) => table === "households" ? hh : prefs);
});
afterEach(cleanup);

describe("household reload safety with mocked auth only", () => {
  it("stays loading through auth resolution until this owner's household query completes", async () => {
    let resolve: (value: unknown) => void = () => {};
    mocks.check.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { result, rerender } = renderHook(() => useHousehold());
    expect(result.current.loading).toBe(true);
    expect(mocks.check).not.toHaveBeenCalled();
    mocks.auth = { user: { id: "fixture-owner" }, loading: false };
    rerender();
    expect(result.current.loading).toBe(true);
    expect(result.current.household).toBeNull();
    await act(async () => resolve({ data: household, error: null }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.household?.id).toBe("fixture-household");
  });
  it("does not reload or clear a household on token refresh with the same user id", async () => {
    mocks.auth = { user: { id: "fixture-owner" }, loading: false };
    const { result, rerender } = renderHook(() => useHousehold());
    await waitFor(() => expect(result.current.loading).toBe(false));
    mocks.auth = { user: { id: "fixture-owner" }, loading: false };
    rerender();
    expect(result.current.household?.id).toBe("fixture-household");
    expect(mocks.check).toHaveBeenCalledTimes(1);
  });
  it("reports errors separately from an absent household and lets retry recover", async () => {
    mocks.auth = { user: { id: "fixture-owner" }, loading: false };
    mocks.check.mockResolvedValueOnce({ data: null, error: { code: "network" } });
    const { result } = renderHook(() => useHousehold());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toMatch(/couldn't load/);
    await act(async () => { await result.current.refresh(); });
    expect(result.current.error).toBeNull();
    expect(result.current.household?.id).toBe("fixture-household");
  });
  it("only returns a missing household after a successful empty query", async () => {
    mocks.auth = { user: { id: "fixture-owner" }, loading: false };
    mocks.check.mockResolvedValue({ data: null, error: null });
    const { result } = renderHook(() => useHousehold());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.household).toBeNull();
  });
  it("never inserts during onboarding when the existing-household check fails", async () => {
    mocks.check.mockResolvedValue({ data: null, error: { code: "network" } });
    await expect(createHouseholdIfMissing(values)).rejects.toThrow("couldn't load");
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("returns the planner handoff when a concurrent insert hits the owner unique constraint", async () => {
    mocks.check.mockResolvedValue({ data: null, error: null });
    mocks.inserted.mockResolvedValue({ data: null, error: { code: "23505" } });
    expect((await createHouseholdIfMissing(values)).alreadyExists).toBe(true);
    expect(mocks.insert).toHaveBeenCalledWith(values);
  });
  it("does not insert if a household already exists", async () => {
    expect((await createHouseholdIfMissing(values)).alreadyExists).toBe(true);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});