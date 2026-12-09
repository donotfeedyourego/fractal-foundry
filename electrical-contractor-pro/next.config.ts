import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "") || undefined,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
