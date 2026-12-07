import { sql } from "drizzle-orm"
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core"

export const bagadAssoSuggestion = pgTable("BagadAssoSuggestion", {
    id: serial().primaryKey(),
    equipmentName: text().notNull(),
    equipmentType: text().notNull(),
    referenceUrl: text(),
    associationName: text().notNull(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    position: text().notNull(),
    contactEmail: text().notNull(),
    details: text().default("").notNull(),
    creationDate: timestamp({ precision: 3 })
        .default(sql`CURRENT_TIMESTAMP`)
        .notNull(),
    archived: timestamp({ precision: 3 })
})

export type BagadAssoSuggestion = typeof bagadAssoSuggestion.$inferSelect
export type NewBagadAssoSuggestion = typeof bagadAssoSuggestion.$inferInsert
