import { sql } from "drizzle-orm"
import { pgTable, pgPolicy, serial, text, integer } from "drizzle-orm/pg-core"

export const member = pgTable.withRLS(
    "Member",
    {
        id: serial().primaryKey(),
        firstName: text().notNull(),
        lastName: text().notNull(),
        email: text().notNull(),
        facebookUrl: text(),
        instagramUrl: text(),
        twitterUrl: text(),
        picturePath: text().notNull(),
        position: text().default("membre actif").notNull(),
        order: integer().default(0).notNull()
    },
    (_table) => [
        pgPolicy("ADMINs can delete members", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can insert members", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can update members", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`,
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("Anyone can read members", {
            for: "select",
            to: ["anon", "authenticated"],
            using: sql`true`
        })
    ]
)

export type Member = typeof member.$inferSelect
export type NewMember = typeof member.$inferInsert
