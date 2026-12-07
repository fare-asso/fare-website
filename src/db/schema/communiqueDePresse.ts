import { sql } from "drizzle-orm"
import {
    pgEnum,
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    integer
} from "drizzle-orm/pg-core"

export const presseType = pgEnum("PresseType", ["CDP", "DDP"])

export const communiqueDePresse = pgTable.withRLS(
    "CommuniqueDePresse",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        filePath: text().notNull(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        size: integer().default(0).notNull(),
        type: presseType().default("CDP").notNull()
    },
    (_table) => [
        pgPolicy("ADMINs can delete press releases", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can insert press releases", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can update press releases", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`,
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("Anyone can read press releases", {
            for: "select",
            to: ["anon", "authenticated"],
            using: sql`true`
        })
    ]
)

export type CommuniqueDePresse = typeof communiqueDePresse.$inferSelect
export type NewCommuniqueDePresse = typeof communiqueDePresse.$inferInsert
export type PresseType = (typeof presseType.enumValues)[number]
