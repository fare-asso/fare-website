import { pgTable, serial, text, integer } from "drizzle-orm/pg-core"

export const linkCategory = pgTable("LinkCategory", {
    id: serial().primaryKey(),
    name: text().notNull(),
    order: integer().default(0).notNull()
})

export type LinkCategory = typeof linkCategory.$inferSelect
export type NewLinkCategory = typeof linkCategory.$inferInsert
