import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    integer,
    uniqueIndex,
    foreignKey
} from "drizzle-orm/pg-core"

import { adhesion } from "./adhesion"
import { user } from "./user"

export const association = pgTable.withRLS(
    "Association",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        major: text().notNull(),
        desc: text().notNull(),
        location: text().notNull(),
        discord: text(),
        facebook: text(),
        instagram: text(),
        logoPath: text().notNull(),
        twitter: text(),
        website: text(),
        birthdate: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        representativeId: text(),
        email: text().default("").notNull(),
        officePath: text(),
        adhesionId: integer(),
        approved: timestamp({ precision: 3 })
    },
    (table) => [
        foreignKey({
            name: "Association_adhesionId_fkey",
            columns: [table.adhesionId],
            foreignColumns: [adhesion.id]
        })
            .onDelete("set null")
            .onUpdate("cascade"),
        foreignKey({
            name: "Association_representativeId_fkey",
            columns: [table.representativeId],
            foreignColumns: [user.id]
        })
            .onDelete("set null")
            .onUpdate("cascade"),
        uniqueIndex("Association_adhesionId_key").using(
            "btree",
            table.adhesionId.asc().nullsLast()
        ),
        uniqueIndex("Association_representativeId_key").using(
            "btree",
            table.representativeId.asc().nullsLast()
        ),
        pgPolicy("ADMINs can delete associations", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can insert associations", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can update associations", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`,
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("Anyone can read associations", {
            for: "select",
            to: ["anon", "authenticated"],
            using: sql`true`
        })
    ]
)

export type Association = typeof association.$inferSelect
export type NewAssociation = typeof association.$inferInsert
