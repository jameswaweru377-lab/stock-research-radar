import {beforeEach, describe, expect, it, vi} from "vitest";

const stub = vi.hoisted(() => ({
  enabled: vi.fn(), owner: vi.fn(), cookie:vi.fn(),
}));
vi.mock("next/headers", () => ({cookies: stub.cookie}));
vi.mock("next/navigation", () => ({redirect: (url: string) => { throw new Error(url); }, notFound: () => { throw new Error("not found"); }}));
vi.mock("@/lib/private-session", () => ({privateEnabled:stub.enabled, ownerFor:stub.owner, accessCookie:"fixture"}));
vi.mock("@/components/personal-holdings", () => ({PersonalHoldings:() => null}));
import Page from "./page";

describe("personal holdings route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    stub.enabled.mockReturnValue(true);
    stub.cookie.mockResolvedValue({get:() => ({value:"mock-session"})});
  });
  it("does not render in demo or when private mode is off", async () => {
    stub.enabled.mockReturnValue(false);
    await expect(Page()).rejects.toThrow("not found");
    expect(stub.owner).not.toHaveBeenCalled();
  });
  it("requires a verified owner before rendering", async () => {
    stub.owner.mockResolvedValue(null);
    await expect(Page()).rejects.toThrow("/login");
    expect(stub.owner).toHaveBeenCalledWith("mock-session");
  });
  it("renders the private view for the verified owner", async () => {
    stub.owner.mockResolvedValue({id:"fictional-owner"});
    await expect(Page()).resolves.toMatchObject({props:{scope:expect.stringMatching(/^[a-f0-9]{64}$/)}});
  });
  it("fails closed on auth errors", async () => {
    stub.owner.mockRejectedValue(new Error("provider"));
    await expect(Page()).rejects.toThrow("not found");
  });
});
