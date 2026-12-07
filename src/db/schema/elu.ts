import {
    pgTable,
    index,
    serial,
    text,
    timestamp,
    integer,
    foreignKey
} from "drizzle-orm/pg-core"

import { conseil } from "./conseil"

export const elu = pgTable(
    "Elu",
    {
        id: serial().primaryKey(),
        name: text().notNull(),
        position: text().notNull(),
        description: text(),
        order: integer().default(0).notNull(),
        deletedAt: timestamp({ precision: 3 }),
        conseilId: integer().notNull()
    },
    (table) => [
        foreignKey({
            name: "Elu_conseilId_fkey",
            columns: [table.conseilId],
            foreignColumns: [conseil.id]
        })
            .onDelete("cascade")
            .onUpdate("cascade"),
        index("Elu_conseilId_idx").using(
            "btree",
            table.conseilId.asc().nullsLast()
        )
    ]
)

export type Elu = typeof elu.$inferSelect
export type NewElu = typeof elu.$inferInsert
