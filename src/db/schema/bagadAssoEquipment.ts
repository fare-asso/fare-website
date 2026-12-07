import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    doublePrecision,
    integer
} from "drizzle-orm/pg-core"

export const bagadAssoEquipment = pgTable.withRLS(
    "BagadAssoEquipment",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        imagePath: text(),
        deposit: doublePrecision().default(0).notNull(),
        quantity: integer().default(1).notNull(),
        deletedAt: timestamp({ precision: 3 }),
        category: text()
    },
    (_table) => [
        pgPolicy("ADMINs can delete equipment", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can insert equipment", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can update equipment", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`
        }),
        pgPolicy("Anyone can read equipment", {
            for: "select",
            to: ["anon", "authenticated"],
            using: sql`true`
        })
    ]
)

export type BagadAssoEquipment = typeof bagadAssoEquipment.$inferSelect
export type NewBagadAssoEquipment = typeof bagadAssoEquipment.$inferInsert
