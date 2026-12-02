import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  output: "export",
  basePath: isProd ? "/KTX.GO" : "",
  assetPrefix: isProd ? "/KTX.GO/" : "",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
