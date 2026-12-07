import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    index,
    serial,
    text,
    timestamp,
    integer,
    boolean,
    foreignKey
} from "drizzle-orm/pg-core"

import { category } from "./category"
import { user } from "./user"

export const event = pgTable.withRLS(
    "Event",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        image: text().notNull(),
        desc: text().notNull(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        startTime: timestamp({ precision: 3 }).notNull(),
        endTime: timestamp({ precision: 3 }).notNull(),
        location: text().notNull(),
        categoryId: integer().notNull(),
        creatorId: text().notNull(),
        visibility: boolean().default(false).notNull()
    },
    (table) => [
        foreignKey({
            name: "Event_categoryId_fkey",
            columns: [table.categoryId],
            foreignColumns: [category.id]
        })
            .onDelete("restrict")
            .onUpdate("cascade"),
        foreignKey({
            name: "Event_creatorId_fkey",
            columns: [table.creatorId],
            foreignColumns: [user.id]
        })
            .onDelete("restrict")
            .onUpdate("cascade"),
        index("Event_categoryId_idx").using(
            "btree",
            table.categoryId.asc().nullsLast()
        ),
        index("Event_creatorId_idx").using(
            "btree",
            table.creatorId.asc().nullsLast()
        ),
        index("idx_event_visibility")
            .using("btree", table.visibility.asc().nullsLast())
            .where(sql`(visibility = true)`),
        pgPolicy("ADMINs can delete events", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can insert events", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("ADMINs can update events", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.is_admin() AS is_admin)`,
            withCheck: sql`( SELECT private.is_admin() AS is_admin)`
        }),
        pgPolicy("Anyone can read visible events", {
            for: "select",
            to: ["anon", "authenticated"],
            using: sql`((visibility = true) OR ( SELECT private.is_admin() AS is_admin))`
        })
    ]
)

export type Event = typeof event.$inferSelect
export type NewEvent = typeof event.$inferInsert
