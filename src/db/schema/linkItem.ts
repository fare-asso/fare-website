import {
    pgTable,
    index,
    serial,
    text,
    integer,
    foreignKey
} from "drizzle-orm/pg-core"

import { linkCategory } from "./linkCategory"

export const linkItem = pgTable(
    "LinkItem",
    {
        id: serial().primaryKey(),
        label: text().notNull(),
        url: text().notNull(),
        order: integer().default(0).notNull(),
        categoryId: integer().notNull()
    },
    (table) => [
        foreignKey({
            name: "LinkItem_categoryId_fkey",
            columns: [table.categoryId],
            foreignColumns: [linkCategory.id]
        })
            .onDelete("cascade")
            .onUpdate("cascade"),
        index("LinkItem_categoryId_idx").using(
            "btree",
            table.categoryId.asc().nullsLast()
        )
    ]
)

export type LinkItem = typeof linkItem.$inferSelect
export type NewLinkItem = typeof linkItem.$inferInsert
