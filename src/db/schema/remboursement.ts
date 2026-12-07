import { sql } from "drizzle-orm"
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core"

export const remboursement = pgTable("Remboursement", {
    id: serial().primaryKey(),
    createdAt: timestamp({ precision: 3 })
        .default(sql`CURRENT_TIMESTAMP`)
        .notNull(),
    archived: timestamp({ precision: 3 }),
    demandeur: text().notNull(),
    association: text(),
    prenom: text().notNull(),
    nom: text().notNull(),
    email: text().notNull(),
    telephone: text().notNull(),
    type: text().notNull(),
    dateVoyage: timestamp({ precision: 3 }),
    depart: text(),
    arrivee: text(),
    personnes: text(),
    objet: text(),
    montantTTC: text(),
    folderPath: text().notNull(),
    ribPath: text().notNull(),
    justificatifsPaths: text()
        .array()
        .default(sql`ARRAY[]::text[]`),
    piecesMetroBusPaths: text()
        .array()
        .default(sql`ARRAY[]::text[]`),
    justificatifsPassagersPaths: text()
        .array()
        .default(sql`ARRAY[]::text[]`)
})

export type Remboursement = typeof remboursement.$inferSelect
export type NewRemboursement = typeof remboursement.$inferInsert
