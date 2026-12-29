import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { env } from "./env";

const g = globalThis as unknown as { __sql?: postgres.Sql; __schema?: Promise<unknown> };

export function db(): postgres.Sql {
  return (g.__sql ??= postgres(env("DATABASE_URL"), { max: 10, onnotice: () => {} }));
}

/** Creates or updates the tables once per process. */
export function ensureSchema() {
  return (g.__schema ??= readFile(path.join(process.cwd(), "db/schema.sql"), "utf8")
    .then((text) => db().unsafe(text))
    .catch((e) => { g.__schema = undefined; throw e; }));
}
