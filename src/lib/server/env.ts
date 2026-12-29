import "server-only";

export function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing setting: ${name}`);
  return v;
}

/** The only numbers this app may ring. */
export const allowedNumbers = () => (process.env.TEST_PHONE_NUMBERS ?? "").split(",").map((n) => n.trim()).filter(Boolean);
