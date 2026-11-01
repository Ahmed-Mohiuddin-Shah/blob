import { describe, expect, it } from "vitest";
import {
  compareAppVersions,
  gateStatus,
  parseAppVersion,
  runVersionCheck,
  validatePolicyVersions,
} from "../modules/app-version";

describe("app-version semver", () => {
  it("parses major.minor.bugfix+build", () => {
    expect(parseAppVersion("1.4.2+87")).toEqual({
      major: 1,
      minor: 4,
      bugfix: 2,
      build: 87,
    });
    expect(parseAppVersion("1.0.0")).toBeNull();
    expect(parseAppVersion("v1.0.0+1")).toBeNull();
  });

  it("compares build numbers", () => {
    const a = parseAppVersion("1.0.0+1")!;
    const b = parseAppVersion("1.0.0+2")!;
    expect(compareAppVersions(a, b)).toBeLessThan(0);
  });
});

describe("app-version gate", () => {
  it("forces below min, suggests below latest", () => {
    expect(gateStatus("1.0.0+1", "1.0.0+5", "1.0.0+10")).toBe("force_update");
    expect(gateStatus("1.0.0+7", "1.0.0+5", "1.0.0+10")).toBe(
      "suggest_update",
    );
    expect(gateStatus("1.0.0+10", "1.0.0+5", "1.0.0+10")).toBe("ok");
  });

  it("rejects min > latest on write", () => {
    expect(validatePolicyVersions("2.0.0+1", "1.0.0+1")).toMatch(/minVersion/);
  });

  it("picks store url by platform", () => {
    const result = runVersionCheck({
      clientVersion: "0.0.0+1",
      platform: "ios",
      policy: {
        id: "1",
        key: "public",
        name: "Public",
        minVersion: "1.0.0+1",
        latestVersion: "1.0.0+1",
        androidStoreUrl: "https://play.example",
        iosStoreUrl: "https://apps.example",
        heading: "Update required",
        message: "Please update",
        githubUrl: "https://github.com/example/blob",
        iconObjectId: null,
        backgroundObjectId: null,
        iconUrl: "https://cdn.example/icon.png",
        backgroundUrl: null,
        androidApk: null,
        iosIpa: null,
      },
    });
    expect(result).toMatchObject({
      status: "force_update",
      storeUrl: "https://apps.example",
      heading: "Update required",
      message: "Please update",
      githubUrl: "https://github.com/example/blob",
      iconUrl: "https://cdn.example/icon.png",
    });
  });
});
