import { pgTable, serial, text } from "drizzle-orm/pg-core"

export const partenaire = pgTable("Partenaire", {
    id: serial().primaryKey(),
    name: text().notNull(),
    description: text().notNull(),
    logoPath: text().notNull()
})

export type Partenaire = typeof partenaire.$inferSelect
export type NewPartenaire = typeof partenaire.$inferInsert
