import { type } from "arktype"
import { and, gt, isNull } from "drizzle-orm"

import { db } from "@/db"
import { bagadAssoEquipment } from "@/db/schema/bagadAssoEquipment"
import {
    computeAvailability,
    fetchConflictingAllocations
} from "@/helpers/bagadAsso/availability"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

// Dates reach the action as ISO strings over the JSON RPC boundary and as
// Date instances from direct callers; both parse to a Date.
const AvailabilityPeriodSchema = type({
    eventDate: "Date | string.date.parse",
    eventEndDate: "Date | string.date.parse"
}).narrow((data) => data.eventEndDate >= data.eventDate)

/** Remaining quantity per equipment id, keyed by the id as a string. */
export type EquipmentAvailability = Record<string, number>

/**
 * Remaining equipment quantities for a date range, for the public Bagad'Asso
 * form. The response only ever contains the caller's own date range and the
 * aggregate remaining quantities per equipment id — never any ticket,
 * association or booking data.
 */
export async function getEquipmentAvailabilityAction(
    input: typeof AvailabilityPeriodSchema.inferIn
): Promise<ActionResult<EquipmentAvailability>> {
    const period = AvailabilityPeriodSchema(input)
    if (period instanceof type.errors) {
        return {
            success: false,
            error: "Les dates de l'évènement sont invalides."
        }
    }

    const fetched = await tryCatch(async () => {
        const stock = await db
            .select({
                id: bagadAssoEquipment.id,
                quantity: bagadAssoEquipment.quantity
            })
            .from(bagadAssoEquipment)
            .where(
                and(
                    isNull(bagadAssoEquipment.deletedAt),
                    gt(bagadAssoEquipment.quantity, 0)
                )
            )
        const allocations = await fetchConflictingAllocations(db, {
            period
        })
        return computeAvailability({ stock, allocations, period })
    })
    if (!fetched.success) {
        captureActionError(fetched.error)
        return {
            success: false,
            error: "Impossible de vérifier les disponibilités. Veuillez réessayer."
        }
    }

    const availability: EquipmentAvailability = {}
    for (const [id, quantity] of fetched.value) {
        availability[String(id)] = quantity
    }
    return { success: true, value: availability }
}
