# PROJECT_ARCHITECTURE.md – All-in-One Fitness-, Ernährungs- & Coaching-PWA

Dieses Dokument definiert die verbindliche Architektur, den Stack, die Sync-Regeln und den 5-Phasen-Entwicklungsplan für alle aktuellen und zukünftigen Ausbaustufen.

---

## 1. Harte Stack-Vorgaben (100 % Vercel Ökosystem)

- **Framework:** Next.js App Router (TypeScript `strict: true`), Tailwind CSS v4, `shadcn/ui`, Lucide React Icons.
- **Cloud-Datenbank:** **Neon Serverless PostgreSQL** (`@neondatabase/serverless`) + **Drizzle ORM** (`drizzle-orm`, `drizzle-kit`).
- **Lokale Datenbank (Local-First):** **IndexedDB via `Dexie.js`** (`dexie`, `dexie-react-hooks`). Kein `localStorage` für App-Daten!
- **Authentifizierung:** Single-User-Passwort-Auth über `APP_PASSWORD` und `AUTH_SECRET` mit `jose` (`HS256`-JWT im `HttpOnly`, `SameSite=Lax`, `Secure`-Cookie `fit_session`).
- **Barcode-Scanner:** `barcode-detector` (WASM-Polyfill, iOS Safari kompatibel).
- **Medien / KI (ab Phase 2/3/5):** Ausschließlich Vercel-Ökosystem (Vercel Blob für Fortschrittsfotos, Vercel AI / Route Handlers). Kein Cloudflare/R2, kein Supabase, kein Firebase.
- **Next.js 15/16 Regeln:** Route `params`, `cookies()` und `headers()` sind `Promise`-basiert (`await`).

---

## 2. Lokale Datumslogik (`YYYY-MM-DD`)

Alle Tageszuordnungen (`date` in `dailyState`, `foodLogs`, `bodyMetrics`, `dailyCheckins`, `progressPhotos`, `workouts`) verwenden **ausschließlich lokale Datumsstrings im Format `YYYY-MM-DD`**.

- **Pflicht:** Immer `src/lib/date.ts` (`getTodayDateString`, `toLocalDateString`, `shiftLocalDate`, `formatLocalDateDisplay`) auf Basis von `getFullYear()`, `getMonth()`, `getDate()` nutzen.
- **Verboten:** `new Date().toISOString().slice(0, 10)` (führt um Mitternacht in CET/CEST zu UTC-Tagesverschiebungen!).

---

## 3. Local-First Sync-Architektur (Dexie.js ↔ Neon Postgres)

### Einheitliche Pflicht-Spalten pro Tabelle
Jede synchronisierte Tabelle in `src/db/schema.ts` besitzt:
- `id`: `uuid` (clientseitig per `crypto.randomUUID()` erzeugt)
- `updatedAt`: `timestamptz` (UTC ISO-8601 String in Dexie)
- `deletedAt`: `timestamptz | null` (Soft-Delete; Datensätze werden **niemals hart gelöscht**, damit Löschungen geräteübergreifend propagiert werden)

### Outbox-Pattern (`syncQueue` + `syncMeta`)
1. **UI-Reads:** Die UI liest ausschließlich reaktiv per `useLiveQuery` aus Dexie (`0 ms` Ladezeit, 100 % offline-fähig).
2. **Lokale Mutationen:** Alle Schreibvorgänge laufen über `upsertLocalRecord` / `softDeleteLocalRecord` (`src/db/local.ts`) in einer **atomaren Dexie-Transaktion**:
   - Setzt `id` (falls neu) und `updatedAt = new Date().toISOString()`.
   - Schreibt den Datensatz in die lokale Tabelle.
   - Schreibt einen **pro `(table, recordId)` deduplizierten** Eintrag in `syncQueue`.
   - Stößt einen debounced Background-Sync (`1,5 s`) an.
3. **Bidirektionaler Sync (`POST /api/sync`):**
   - **Push:** Sendet die Outbox-Einträge in Foreign-Key-sicherer Reihenfolge (`userSettings` → `dailyState` → `categories` → `products` → `recipes` → `recipeItems` → `foodLogs` usw.) an Postgres. Serverseitig gilt **Last-Write-Wins** (`INSERT ... ON CONFLICT (id) DO UPDATE ... WHERE excluded.updated_at >= existing.updated_at`).
   - **Pull:** Fragt alle Datensätze mit `updated_at > lastPulledAt` (inkl. `deletedAt IS NOT NULL`) plus `serverTime` ab.
   - **Merge:** Lokale Einträge mit noch ungesynctem `syncQueue`-Eintrag werden nur überschrieben, wenn der Server-Timestamp strikt neuer ist; danach wird `lastPulledAt = serverTime` gespeichert.
4. **Sync-Trigger:** App-Start, `window` `online`-Event, `document` `visibilitychange` (`visible`), debounced nach lokaler Mutation sowie manueller Trigger.

---

## 4. 5-Phasen-Entwicklungsplan (Gesamt-Roadmap)

Das komplette Postgres-Schema (`src/db/schema.ts`) ist bereits ab Phase 1 für alle 5 Phasen vorbereitet:

1. **Phase 1 (Aktuelles MVP):**
   - Projekt-Fundament, Single-User-Auth, Local-First Sync-Engine (`userSettings`, `dailyState`, `categories`, `products`, `foodLogs`).
   - Mobile-First PWA-Shell mit Bottom-Tab-Bar + Quick-Add-Sheet.
   - Heute-Dashboard (Kalorien/Makros/Zusatzwerte + Tages-Slots).
   - Ernährungstagebuch (6 Meal-Slots), eigene Produktdatenbank & Kategorien, iOS-tauglicher Barcode-Scanner mit Open-Food-Facts-Normalizer (`src/lib/off-normalizer.ts`).
   - Basis-Einstellungen (`fixedTargets`) & Sync-Diagnose.
2. **Phase 2 (Rezepte, Rest-Makro-Finder, Einkaufsliste & KI-Ernährung):**
   - `recipes` & `recipeItems`, aufklappbare Mahlzeiten-Snapshots (`mealGroupId`, `mealGroupLabel`).
   - Rest-Makro-Finder (Vorschläge passend zu offenen Tagesmakros).
   - `shoppingListItems` (offline-fähig).
   - Multimodaler KI-Foto- & Sprach-Scanner (`loggedVia: "ai_scan"`).
3. **Phase 3 (Körperdaten, Check-Ins & Fortschrittsfotos):**
   - `bodyMetrics`, `dailyCheckins` (Energie, Hunger, Stress, Muskelkater, Verdauung, Stimmung).
   - `progressPhotos` mit privatem Vercel Blob Storage (`blobPath`).
   - Trend-Charts (7-/14-/30-Tage-Glättung).
4. **Phase 4 (Training & Progressive Overload):**
   - `exercises`, `workoutTemplates`, `workoutTemplateExercises`, `workouts`, `workoutSets`.
   - Live-Workout-Tracker mit Pausen-Timer, RPE/RIR, automatischer Progressive-Overload-Historie.
5. **Phase 5 (Wearables, Adaptives Kalorienziel & KI-Coaching):**
   - Nutzung von `dailyState` (`activeKcal`, `steps`, `sleepMinutes`, `restingHr`, `wearableSyncedAt`) und `workouts` (`externalId`, `externalSource`).
   - Aktivierung von `calorieMode: "day_type" | "activity_adaptive"` mit `activityBurnFactor`.
   - Wöchentliche KI-Coaching-Auswertung über Ernährung, Gewichtstrend, Regeneration & Training.
