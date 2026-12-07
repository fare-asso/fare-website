import { sql } from "drizzle-orm"
import { pgTable, serial, text, integer } from "drizzle-orm/pg-core"

export const instance = pgTable("Instance", {
    id: serial().primaryKey(),
    name: text().notNull(),
    contactEmail: text().notNull(),
    description: text(),
    logoPaths: text()
        .array()
        .default(sql`ARRAY[]::text[]`),
    order: integer().default(0).notNull()
})

export type Instance = typeof instance.$inferSelect
export type NewInstance = typeof instance.$inferInsert
