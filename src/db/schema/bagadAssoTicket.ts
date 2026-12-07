import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    serial,
    text,
    timestamp,
    integer
} from "drizzle-orm/pg-core"

export const bagadAssoTicket = pgTable.withRLS(
    "BagadAssoTicket",
    {
        id: serial().primaryKey(),
        association: text().notNull(),
        firstName: text().notNull(),
        lastName: text().notNull(),
        phoneNumber: text(),
        eventName: text().notNull(),
        eventType: text().notNull(),
        eventDate: timestamp({ precision: 3 }).notNull(),
        eventAddr: text().notNull(),
        estimatedParticipants: integer().default(0).notNull(),
        creationDate: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        associationEmail: text().notNull(),
        representativeEmail: text().notNull(),
        deleted: timestamp({ precision: 3 }),
        position: text().default("").notNull(),
        eventEndDate: timestamp({ precision: 3 }),
        validated: timestamp({ precision: 3 }),
        equipmentRevision: integer().default(0).notNull()
    },
    (_table) => [
        pgPolicy("ADMINs can delete tickets", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can update tickets", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs with permission can read tickets", {
            for: "select",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)`
        }),
        pgPolicy("Anyone can submit ticket", {
            for: "insert",
            to: ["anon", "authenticated"],
            withCheck: sql`true`
        })
    ]
)

export type BagadAssoTicket = typeof bagadAssoTicket.$inferSelect
export type NewBagadAssoTicket = typeof bagadAssoTicket.$inferInsert
