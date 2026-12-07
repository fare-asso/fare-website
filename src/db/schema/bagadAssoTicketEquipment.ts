import {
    pgTable,
    primaryKey,
    index,
    integer,
    boolean,
    foreignKey
} from "drizzle-orm/pg-core"

import { bagadAssoEquipment } from "./bagadAssoEquipment"
import { bagadAssoTicket } from "./bagadAssoTicket"

export const bagadAssoTicketEquipment = pgTable(
    "BagadAssoTicketEquipment",
    {
        ticketId: integer().notNull(),
        equipmentId: integer().notNull(),
        requestedQuantity: integer().notNull(),
        allocatedQuantity: integer().notNull(),
        includedInContract: boolean().default(false)
    },
    (table) => [
        foreignKey({
            name: "BagadAssoTicketEquipment_equipmentId_fkey",
            columns: [table.equipmentId],
            foreignColumns: [bagadAssoEquipment.id]
        })
            .onDelete("restrict")
            .onUpdate("cascade"),
        foreignKey({
            name: "BagadAssoTicketEquipment_ticketId_fkey",
            columns: [table.ticketId],
            foreignColumns: [bagadAssoTicket.id]
        })
            .onDelete("cascade")
            .onUpdate("cascade"),
        primaryKey({
            columns: [table.ticketId, table.equipmentId],
            name: "BagadAssoTicketEquipment_pkey"
        }),
        index("BagadAssoTicketEquipment_equipmentId_idx").using(
            "btree",
            table.equipmentId.asc().nullsLast()
        )
    ]
)

export type BagadAssoTicketEquipment =
    typeof bagadAssoTicketEquipment.$inferSelect
export type NewBagadAssoTicketEquipment =
    typeof bagadAssoTicketEquipment.$inferInsert
