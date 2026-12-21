import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev only: extra hosts allowed to load dev assets, e.g. LQS_DEV_ORIGINS=10.60.230.43 to open
  // the dev server from a phone on the same network. Comma-separated; empty by default.
  allowedDevOrigins: (process.env.LQS_DEV_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  webpack:(config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
      };
    }
    return config;
  },
  async redirects() {
    return [
      { source: "/home", destination: "/", permanent: false },
      { source: "/playground", destination: "/lab", permanent: false },
      { source: "/ide", destination: "/code", permanent: false },
      { source: "/progress", destination: "/dashboard", permanent: false },
    ];
  },
};

export default nextConfig;
