import { sql } from "drizzle-orm"
import {
    jsonb,
    pgTable,
    serial,
    text,
    timestamp,
    uniqueIndex
} from "drizzle-orm/pg-core"

/**
 * One row of the "Dépense(s)" table of the fiche de remboursement.
 * `montant` is the requested amount in euros; `date` is an ISO date string
 * (yyyy-MM-dd). Rows are only ever displayed, never queried individually.
 */
export interface RemboursementDepense {
    date: string
    objet: string
    montant: number
    commentaire: string | null
}

export const remboursement = pgTable(
    "Remboursement",
    {
        id: serial().primaryKey(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        archived: timestamp({ precision: 3 }),
        numeroFDR: text().notNull(),
        demandeur: text().notNull(),
        association: text(),
        prenom: text().notNull(),
        nom: text().notNull(),
        email: text().notNull(),
        telephone: text().notNull(),
        adresse: text().notNull(),
        ville: text().notNull(),
        codePostal: text().notNull(),
        virementOrdre: text().notNull(),
        type: text().notNull(),
        personnes: text(),
        depenses: jsonb()
            .$type<RemboursementDepense[]>()
            .notNull()
            .default(sql`'[]'::jsonb`),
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
    },
    (table) => [uniqueIndex("Remboursement_numeroFDR_key").on(table.numeroFDR)]
)

export type Remboursement = typeof remboursement.$inferSelect
export type NewRemboursement = typeof remboursement.$inferInsert
