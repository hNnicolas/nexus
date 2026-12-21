import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: ["@nexus/api", "@nexus/mini-golf-world", "@nexus/game-sdk", "@nexus/shared-types"],
  // Binaire natif (Argon2) : chargé depuis node_modules, pas bundlé.
  serverExternalPackages: ["@node-rs/argon2"],
  turbopack: {
    rules: { "*.glsl": { loaders: ["raw-loader"], as: "*.js" } },
  },
  async headers() {
    return [
      {
        source: "/assets/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default config;
