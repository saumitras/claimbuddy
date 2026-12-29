import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  outputFileTracingIncludes: { "/*": ["./db/schema.sql", "./samples/*.jpg", "./samples/*.pdf"] },
};
export default config;
