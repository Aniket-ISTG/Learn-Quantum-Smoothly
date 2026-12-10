import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  webpack: (config, { isServer }) => {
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
