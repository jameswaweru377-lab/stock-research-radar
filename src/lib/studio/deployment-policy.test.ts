import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("controlled Vercel releases", () => {
  it("requires an explicit production deployment for every Git branch", () => {
    const config = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8"));
    expect(config.git.deploymentEnabled).toBe(false);
  });
});
