import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

/** Runs the real models on invented claims: pnpm test:live. Costs a few rupees. */
const env = Object.fromEntries([...readFileSync(".env", "utf8").matchAll(/^(\w+)=(.*)$/gm)].map((m) => [m[1], m[2]!.trim().replace(/^["']|["']$/g, "")]));
export default defineConfig({
  resolve: { alias: { "@": path.resolve("src"), "server-only": path.resolve("tests/live/empty.ts") } },
  test: { include: ["tests/live/**/*.live.ts"], testTimeout: 120_000, hookTimeout: 120_000, env },
});
