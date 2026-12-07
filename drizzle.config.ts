import { defineConfig } from "drizzle-kit"

import { loadDbUrl } from "./src/db/loadUrl"

const DIRECT_URL_VAR = "SUPABASE_POSTGRES_PRISMA_DIRECT_URL"

const directUrl =
    loadDbUrl(DIRECT_URL_VAR) ??
    `postgresql://${DIRECT_URL_VAR}-is-not-set@localhost/postgres`

export default defineConfig({
    dialect: "postgresql",
    // One file per table, gathered by the barrel (index.ts) — pointing at
    // the barrel rather than the folder avoids loading every table twice.
    schema: "./src/db/schema/index.ts",
    out: "./drizzle",
    dbCredentials: {
        // Migrations need a direct (non-pooled) connection — the pooled
        // SUPABASE_POSTGRES_PRISMA_URL goes through pgbouncer which does
        // not support the prepared statements migrations rely on.
        url: directUrl
    },
    // Supabase ships its own schemas (auth, storage, realtime…) that must
    // never end up in the Drizzle schema or generated migrations.
    schemaFilter: ["public"],
    // Keep Prisma's migration log out of the introspected schema; the
    // `migrations/` folder stays in git as the pre-Drizzle history archive.
    tablesFilter: ["*", "!_prisma_migrations"]
})
