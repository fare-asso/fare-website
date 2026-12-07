import {
    pgTable,
    index,
    serial,
    text,
    integer,
    foreignKey
} from "drizzle-orm/pg-core"

import { instance } from "./instance"

export const conseil = pgTable(
    "Conseil",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        description: text(),
        order: integer().default(0).notNull(),
        instanceId: integer().notNull()
    },
    (table) => [
        foreignKey({
            name: "Conseil_instanceId_fkey",
            columns: [table.instanceId],
            foreignColumns: [instance.id]
        })
            .onDelete("cascade")
            .onUpdate("cascade"),
        index("Conseil_instanceId_idx").using(
            "btree",
            table.instanceId.asc().nullsLast()
        )
    ]
)

export type Conseil = typeof conseil.$inferSelect
export type NewConseil = typeof conseil.$inferInsert
