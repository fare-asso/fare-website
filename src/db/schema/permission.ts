import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    uniqueIndex
} from "drizzle-orm/pg-core"

export const permission = pgTable.withRLS(
    "Permission",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        description: text(),
        category: text().default("").notNull(),
        title: text().default("Permission").notNull()
    },
    (table) => [
        uniqueIndex("Permission_name_key").using(
            "btree",
            table.name.asc().nullsLast()
        ),
        pgPolicy("ADMINs can read permissions", {
            for: "select",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`
        })
    ]
)

export type Permission = typeof permission.$inferSelect
export type NewPermission = typeof permission.$inferInsert
