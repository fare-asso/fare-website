import type { NodePgDatabase } from "drizzle-orm/node-postgres"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"
import { isProduction } from "std-env"

import { env } from "@/env"

import { relations } from "./relations"

/** Root database client type (relational queries included). */
export type Db = NodePgDatabase<typeof relations>

/** Transaction-scoped client, as passed to `db.transaction(async (tx) => …)`. */
export type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0]

/** Root client or transaction — for helpers usable from either. */
export type DbClient = Db | DbTx

const dbSingleton = () => {
    const pool = new Pool({
        connectionString: env.SUPABASE_POSTGRES_PRISMA_URL,
        // `pg` has no connection timeout by default (0); keep the 5s
        // timeout the Prisma setup used so a stuck connection fails fast.
        connectionTimeoutMillis: 5000
    })
    return drizzle({ client: pool, relations })
}

declare const globalThisWithDb: {
    dbGlobal: ReturnType<typeof dbSingleton>
} & typeof globalThis

const db =
    (globalThis as unknown as typeof globalThisWithDb).dbGlobal ?? dbSingleton()

export { db }

if (!isProduction)
    (globalThis as unknown as typeof globalThisWithDb).dbGlobal = db
