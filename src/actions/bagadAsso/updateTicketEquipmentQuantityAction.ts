import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { and, eq, isNull } from "drizzle-orm"

import { db, type DbTx } from "@/db"
import { bagadAssoEquipment } from "@/db/schema/bagadAssoEquipment"
import { bagadAssoTicket } from "@/db/schema/bagadAssoTicket"
import { bagadAssoTicketEquipment } from "@/db/schema/bagadAssoTicketEquipment"
import {
    computeAvailability,
    fetchConflictingAllocations,
    lockEquipmentAvailability
} from "@/helpers/bagadAsso/availability"
import { ticketEquipmentInclude } from "@/helpers/bagadAsso/ticketEquipment"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

const PositiveInt = type("0 < number.integer <= 2147483647")
const UpdateTicketEquipmentQuantitySchema = type({
    ticketId: PositiveInt,
    equipmentId: PositiveInt,
    quantity: PositiveInt
})

export async function updateTicketEquipmentQuantityAction(
    input: typeof UpdateTicketEquipmentQuantitySchema.infer,
    context?: ActionAPIContext
): Promise<ActionResult<{ quantity: number }>> {
    const auth = await tryCatch(() => getUserWithPermissions(context))
    if (!auth.success) {
        captureActionError(auth.error)
        return { success: false, error: "Échec de l'authentification" }
    }
    const user = auth.value
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:bagad-ticket")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }
    const data = UpdateTicketEquipmentQuantitySchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const found = await tryCatch(() =>
        db.query.bagadAssoTicket.findFirst({
            where: { id: data.ticketId },
            with: ticketEquipmentInclude
        })
    )
    if (!found.success) {
        captureActionError(found.error)
        return { success: false, error: "Echec de la récupération du ticket" }
    }
    const ticket = found.value ?? null
    if (!ticket) return { success: false, error: "Ticket introuvable" }
    if (ticket.deleted || ticket.validated) {
        return { success: false, error: "Ce ticket ne peut plus être modifié" }
    }

    const line = ticket.equipments.find(
        (item) => item.equipmentId === data.equipmentId
    )
    if (!line) return { success: false, error: "Matériel absent du ticket" }
    if (line.equipment.deletedAt) {
        return { success: false, error: "Ce matériel a été supprimé" }
    }

    const saved = await tryCatch(() =>
        db.transaction(
            async (tx: DbTx): Promise<ActionResult<{ quantity: number }>> => {
                // Serialize with public submissions claiming the same stock.
                await lockEquipmentAvailability(tx)

                const stock = await tx
                    .select({
                        id: bagadAssoEquipment.id,
                        quantity: bagadAssoEquipment.quantity
                    })
                    .from(bagadAssoEquipment)
                    .where(
                        and(
                            eq(bagadAssoEquipment.id, data.equipmentId),
                            isNull(bagadAssoEquipment.deletedAt)
                        )
                    )
                if (stock.length === 0) {
                    return {
                        success: false,
                        error: "Ce matériel a été supprimé"
                    }
                }
                const allocations = await fetchConflictingAllocations(tx, {
                    period: ticket,
                    equipmentIds: [data.equipmentId]
                })
                const availability = computeAvailability({
                    stock,
                    allocations,
                    period: ticket,
                    excludeTicketId: ticket.id
                })
                const available = availability.get(data.equipmentId) ?? 0
                // Only increases are capped: lowering an allocation always
                // frees stock, even from an over-allocated state.
                if (
                    data.quantity > line.allocatedQuantity &&
                    data.quantity > available
                ) {
                    return {
                        success: false,
                        error: "La quantité demandée dépasse le stock disponible sur la période de l'évènement"
                    }
                }

                // Serialize allocation edits and contract finalization on the
                // parent row.
                const claim = await tx
                    .update(bagadAssoTicket)
                    .set({ equipmentRevision: ticket.equipmentRevision + 1 })
                    .where(
                        and(
                            eq(bagadAssoTicket.id, ticket.id),
                            isNull(bagadAssoTicket.deleted),
                            isNull(bagadAssoTicket.validated),
                            eq(
                                bagadAssoTicket.equipmentRevision,
                                ticket.equipmentRevision
                            )
                        )
                    )
                    .returning({ id: bagadAssoTicket.id })
                if (claim.length !== 1) {
                    return {
                        success: false,
                        error: "Ce ticket a été modifié entre-temps. Veuillez le recharger."
                    }
                }
                await tx
                    .update(bagadAssoTicketEquipment)
                    .set({ allocatedQuantity: data.quantity })
                    .where(
                        and(
                            eq(bagadAssoTicketEquipment.ticketId, ticket.id),
                            eq(
                                bagadAssoTicketEquipment.equipmentId,
                                data.equipmentId
                            )
                        )
                    )
                return { success: true, value: { quantity: data.quantity } }
            }
        )
    )
    if (!saved.success) {
        captureActionError(saved.error)
        return { success: false, error: "Echec de la mise à jour du ticket" }
    }
    return saved.value
}
