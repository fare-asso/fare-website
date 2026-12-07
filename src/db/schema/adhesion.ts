import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    integer,
    boolean,
    jsonb
} from "drizzle-orm/pg-core"

export const adhesion = pgTable.withRLS(
    "Adhesion",
    {
        id: serial().primaryKey(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        association: text().notNull(),
        folderPath: text().notNull(),
        adresseAdministrative: text().default("").notNull(),
        archived: timestamp({ precision: 3 }),
        bureau: jsonb(),
        college: text().default("").notNull(),
        dateAG: timestamp({ precision: 3 }),
        email: text().default("").notNull(),
        nomComplet: text().default("").notNull(),
        nombreAdherents: integer().default(0).notNull(),
        nombreEtudiantsRepresentes: integer().default(0).notNull(),
        objetPrincipal: text().default("").notNull(),
        sigle: text().default("").notNull(),
        telephoneFixe: text(),
        telephonePortable: text().default("").notNull(),
        bilanFinancierPath: text(),
        engagementCotisation: boolean().default(false).notNull(),
        extraitPVPath: text().default("").notNull(),
        filiere: text().default("").notNull(),
        lettreEngagementPath: text(),
        logoPath: text().default("").notNull(),
        numeroSalle: text().default("").notNull(),
        recepissePath: text().default("").notNull(),
        reglementInterieurPath: text(),
        siegeSocial: text().default("").notNull(),
        statutsPath: text().default("").notNull(),
        photosPaths: text().array()
    },
    (_table) => [
        pgPolicy("ADMINs can delete adhesions", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:adhesions'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can update adhesions", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:adhesions'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('access:adhesions'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs with permission can read adhesions", {
            for: "select",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:adhesions'::text) AS has_permission)`
        }),
        pgPolicy("Anyone can submit adhesion", {
            for: "insert",
            to: ["anon", "authenticated"],
            withCheck: sql`true`
        })
    ]
)

export type Adhesion = typeof adhesion.$inferSelect
export type NewAdhesion = typeof adhesion.$inferInsert
