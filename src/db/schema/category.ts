import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    uniqueIndex
} from "drizzle-orm/pg-core"

export const category = pgTable.withRLS(
    "Category",
    {
        id: serial().primaryKey(),
        name: text().notNull()
    },
    (table) => [
        uniqueIndex("Category_name_key").using(
            "btree",
            table.name.asc().nullsLast()
        ),
        pgPolicy("ADMINs can delete categories", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can insert categories", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can update categories", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`,
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("Anyone can read categories", {
            for: "select",
            to: ["anon", "authenticated"],
            using: sql`true`
        })
    ]
)

export type Category = typeof category.$inferSelect
export type NewCategory = typeof category.$inferInsert
