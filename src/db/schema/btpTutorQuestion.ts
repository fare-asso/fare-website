import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    boolean
} from "drizzle-orm/pg-core"

export const btpTutorQuestion = pgTable.withRLS(
    "BTPTutorQuestion",
    {
        id: serial().primaryKey(),
        firstName: text().notNull(),
        lastName: text().notNull(),
        major: text().notNull(),
        studyYear: text().notNull(),
        question: text().notNull(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        read: boolean().default(false).notNull(),
        email: text().notNull(),
        archived: timestamp({ precision: 3 })
    },
    (_table) => [
        pgPolicy("ADMINs can delete questions", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can update questions", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs with permission can read questions", {
            for: "select",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`
        }),
        pgPolicy("Anyone can submit question", {
            for: "insert",
            to: ["anon", "authenticated"],
            withCheck: sql`true`
        })
    ]
)

export type BTPTutorQuestion = typeof btpTutorQuestion.$inferSelect
export type NewBTPTutorQuestion = typeof btpTutorQuestion.$inferInsert
