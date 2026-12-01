import { defineConfig } from "drizzle-kit";

// Next.js speichert Neon-Variablen in `.env.local`; drizzle-kit lädt standardmäßig nur `.env`.
try {
  process.loadEnvFile(".env.local");
} catch {
  // Optional: in CI oder bei bereits gesetztem Environment ignorieren
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    // Laut neon-postgres Skill für Schema-Push/Migrationen die direkte (unpooled) URL bevorzugen
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
  verbose: true,
  strict: true,
});
