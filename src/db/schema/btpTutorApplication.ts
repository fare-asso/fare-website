import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    boolean
} from "drizzle-orm/pg-core"

export const btpTutorApplication = pgTable.withRLS(
    "BTPTutorApplication",
    {
        id: serial().primaryKey(),
        firstName: text().notNull(),
        lastName: text().notNull(),
        email: text().notNull(),
        major: text().notNull(),
        studyYear: text().notNull(),
        mlPath: text().notNull(),
        cvPath: text().notNull(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        approved: boolean().default(false).notNull(),
        archived: timestamp({ precision: 3 })
    },
    (_table) => [
        pgPolicy("ADMINs can delete applications", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can update applications", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs with permission can read applications", {
            for: "select",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:btp'::text) AS has_permission)`
        }),
        pgPolicy("Anyone can submit application", {
            for: "insert",
            to: ["anon", "authenticated"],
            withCheck: sql`true`
        })
    ]
)

export type BTPTutorApplication = typeof btpTutorApplication.$inferSelect
export type NewBTPTutorApplication = typeof btpTutorApplication.$inferInsert
