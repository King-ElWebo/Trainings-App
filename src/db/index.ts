import { parseEnv } from "@neon/env";
import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import neonConfig from "../../neon";
import { schema } from "./schema";

type DatabaseInstance = NeonHttpDatabase<typeof schema>;

let cachedDb: DatabaseInstance | null = null;

/**
 * Lazy-Initialisierung des Neon-Postgres-Clients über `@neon/env` (`DATABASE_URL` pooled).
 * Verhindert Build-Time-Crashes, wenn Env-Variablen während `next build` nicht gesetzt sind.
 */
export function getDb(): DatabaseInstance {
  if (cachedDb) {
    return cachedDb;
  }

  const { postgres } = parseEnv(neonConfig, ["DATABASE_URL"]);
  const sql = neon(postgres.databaseUrl);
  cachedDb = drizzle(sql, { schema });
  return cachedDb;
}

export const db: DatabaseInstance = new Proxy({} as DatabaseInstance, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export { schema };
