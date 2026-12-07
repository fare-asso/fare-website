import type { ActionAPIContext } from "astro:actions"
import { asc, isNull } from "drizzle-orm"

import { db } from "@/db"
import type { BagadAssoEquipment } from "@/db/schema"
import { bagadAssoEquipment } from "@/db/schema/bagadAssoEquipment"
import { getNextBookingsByEquipment } from "@/helpers/bagadAsso"
import type { EquipmentNextBooking } from "@/helpers/bagadAsso"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { StorageUtils } from "@/helpers/supabase/storageUtils"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export type EquipmentWithDetails = {
    equipment: BagadAssoEquipment
    imageUrl: string | null
    nextBooking: EquipmentNextBooking | null
}

export async function fetchEquipments(): Promise<
    EquipmentWithDetails[] | null
> {
    const storage = new StorageUtils()
    const result = await tryCatch(
        Promise.all([
            db
                .select()
                .from(bagadAssoEquipment)
                .where(isNull(bagadAssoEquipment.deletedAt))
                .orderBy(asc(bagadAssoEquipment.name)),
            getNextBookingsByEquipment()
        ])
    )
    if (!result.success) {
        captureActionError(result.error)
        return null
    }
    const [equipments, nextBookings] = result.value
    return equipments.map((equipment) => ({
        equipment,
        imageUrl: equipment.imagePath
            ? storage
                  .from("equipment-pictures")
                  .getPublicUrl(equipment.imagePath)
            : null,
        nextBooking: nextBookings.get(equipment.id) ?? null
    }))
}

export async function listEquipmentsAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<EquipmentWithDetails[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:bagad-asso")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const equipments = await fetchEquipments()
    if (!equipments) {
        return { success: false, error: "Échec du chargement du matériel." }
    }
    return { success: true, value: equipments }
}
