import { sql } from "drizzle-orm"
import {
    pgTable,
    serial,
    text,
    timestamp,
    jsonb,
    uniqueIndex
} from "drizzle-orm/pg-core"

export const locationCache = pgTable.withRLS(
    "LocationCache",
    {
        id: serial().primaryKey(),
        query: text().notNull(),
        response: jsonb().array(),
        lastAccessedAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull()
    },
    (table) => [
        uniqueIndex("LocationCache_query_key").using(
            "btree",
            table.query.asc().nullsLast()
        )
    ]
)

export type LocationCache = typeof locationCache.$inferSelect
export type NewLocationCache = typeof locationCache.$inferInsert
