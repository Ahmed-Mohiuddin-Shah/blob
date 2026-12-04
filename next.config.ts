import type { NextConfig } from "next";

const IMMUTABLE_YEAR =
  "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
  transpilePackages: ["blob-editor"],
  serverExternalPackages: [
    "@napi-rs/canvas",
    "ffmpeg-static",
    "gifenc",
    "pdf-lib",
  ],
  // Prompt-manager visual tests send GIF/video base64 via server actions.
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  async headers() {
    return [
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: IMMUTABLE_YEAR }],
      },
      {
        source: "/icons/:path*",
        headers: [{ key: "Cache-Control", value: IMMUTABLE_YEAR }],
      },
    ];
  },
};

export default nextConfig;
