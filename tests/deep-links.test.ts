import { describe, expect, it } from "vitest";
import {
  buildAasaJson,
  buildAssetLinksJson,
  type DeepLinkConfigDto,
} from "../lib/app-version/deep-links";

const empty: DeepLinkConfigDto = {
  androidPackageName: null,
  androidSha256Fingerprints: [],
  iosTeamId: null,
  iosBundleId: null,
  pathPrefixes: ["*"],
  updatedAt: null,
};

describe("deep-link association builders", () => {
  it("returns null when android incomplete", () => {
    expect(buildAssetLinksJson(empty)).toBeNull();
    expect(
      buildAssetLinksJson({
        ...empty,
        androidPackageName: "com.example.blob",
      }),
    ).toBeNull();
  });

  it("builds assetlinks when package + fingerprints set", () => {
    const json = buildAssetLinksJson({
      ...empty,
      androidPackageName: "com.example.blob",
      androidSha256Fingerprints: ["AA:BB"],
    });
    expect(json).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.example.blob",
          sha256_cert_fingerprints: ["AA:BB"],
        },
      },
    ]);
  });

  it("builds AASA when team + bundle set", () => {
    expect(buildAasaJson(empty)).toBeNull();
    expect(
      buildAasaJson({
        ...empty,
        iosTeamId: "ABCD1234",
        iosBundleId: "com.example.blob",
        pathPrefixes: ["/stickers/*", "*"],
      }),
    ).toEqual({
      applinks: {
        apps: [],
        details: [
          {
            appID: "ABCD1234.com.example.blob",
            paths: ["/stickers/*", "*"],
          },
        ],
      },
    });
  });
});
