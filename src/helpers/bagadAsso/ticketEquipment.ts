import type { Db } from "@/db"
import type {
    BagadAssoEquipment,
    BagadAssoTicket,
    BagadAssoTicketEquipment
} from "@/db/schema"

type TicketFindFirstConfig = Parameters<
    Db["query"]["bagadAssoTicket"]["findFirst"]
>[0]

/**
 * Relational-query `with` config loading a ticket's equipment lines with
 * their catalogue rows, in a stable catalogue-id order.
 */
export const ticketEquipmentInclude = {
    equipments: {
        orderBy: { equipmentId: "asc" },
        with: { equipment: true }
    }
} satisfies NonNullable<TicketFindFirstConfig>["with"]

export type TicketWithEquipment = BagadAssoTicket & {
    equipments: (BagadAssoTicketEquipment & {
        equipment: BagadAssoEquipment
    })[]
}

export type TicketEquipmentLine = {
    id: number
    requestedQuantity: number
    allocatedQuantity: number
    includedInContract: boolean | null
    deposit: number
    name: string
    imagePath: string | undefined
    deletedAt?: Date | null
    checked?: boolean
}

export function mapTicketEquipment(
    ticket: TicketWithEquipment
): TicketEquipmentLine[] {
    return ticket.equipments.map((line) => ({
        id: line.equipmentId,
        requestedQuantity: line.requestedQuantity,
        allocatedQuantity: line.allocatedQuantity,
        includedInContract: line.includedInContract,
        deposit: line.equipment.deposit,
        name: line.equipment.name,
        imagePath: line.equipment.imagePath ?? undefined,
        deletedAt: line.equipment.deletedAt,
        checked:
            line.includedInContract === true &&
            (ticket.validated !== null || line.equipment.deletedAt === null)
    }))
}
