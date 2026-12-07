import { randomUUID } from "node:crypto"

import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { and, eq, isNull } from "drizzle-orm"

import { db } from "@/db"
import { bagadAssoEquipment } from "@/db/schema/bagadAssoEquipment"
import { hasPermission } from "@/helpers/permissions"
import {
    createAdminClient,
    getUserWithPermissions
} from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import {
    EditEquipmentSchema,
    type TEditEquipment
} from "@/schemas/bagadEquipment"

export async function editEquipmentAction(
    input: TEditEquipment,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:bagad-equipment")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const data = EditEquipmentSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const current = await tryCatch(
        db
            .select({ imagePath: bagadAssoEquipment.imagePath })
            .from(bagadAssoEquipment)
            .where(
                and(
                    eq(bagadAssoEquipment.id, data.id),
                    isNull(bagadAssoEquipment.deletedAt)
                )
            )
            .limit(1)
    )
    if (!current.success) {
        captureActionError(current.error)
        return {
            success: false,
            error: "Échec de la récupération de l'équipement."
        }
    }
    const [currentRow] = current.value
    if (currentRow == null) {
        return { success: false, error: "Équipement non trouvé." }
    }

    const supabase = createAdminClient()
    const oldImagePath = currentRow.imagePath
    let imagePath = oldImagePath
    // Track a fresh upload so we can roll it back if the DB write fails.
    let uploadedPath: string | null = null

    if (data.image) {
        const fileExt = data.image.name.split(".").pop() ?? "bin"
        const newPath = `${randomUUID()}.${fileExt}`
        const upload = await tryCatch(
            supabase.storage
                .from("equipment-pictures")
                .upload(newPath, data.image, { contentType: data.image.type })
        )
        if (!upload.success) {
            captureActionError(upload.error)
            return { success: false, error: "Échec de l'upload de l'image." }
        }
        imagePath = upload.value.path
        uploadedPath = upload.value.path
    } else if (data.removeImage) {
        imagePath = null
    }

    const updated = await tryCatch(
        db
            .update(bagadAssoEquipment)
            .set({
                name: data.name,
                category: data.category,
                deposit: data.deposit,
                quantity: data.quantity,
                imagePath
            })
            .where(
                and(
                    eq(bagadAssoEquipment.id, data.id),
                    isNull(bagadAssoEquipment.deletedAt)
                )
            )
    )
    if (!updated.success) {
        captureActionError(updated.error)
        // Roll back the orphaned upload; leave the existing image intact.
        if (uploadedPath) {
            await tryCatch(
                supabase.storage
                    .from("equipment-pictures")
                    .remove([uploadedPath])
            )
        }
        return {
            success: false,
            error: "Echec de la modification de l'équipement. Veuillez réessayer."
        }
    }

    // The write succeeded — drop the previous image if it is no longer used.
    if (oldImagePath && oldImagePath !== imagePath) {
        await tryCatch(
            supabase.storage.from("equipment-pictures").remove([oldImagePath])
        )
    }

    return { success: true }
}
