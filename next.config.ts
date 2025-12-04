import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Force Turbopack to treat this folder as the workspace root to avoid picking the parent lockfile
    root: __dirname,
  },
};

export default nextConfig;
