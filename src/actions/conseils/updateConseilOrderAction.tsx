import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db, type DbTx } from "@/db"
import { conseil } from "@/db/schema/conseil"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { OrderSchema, type TOrder } from "@/schemas/elu"

export async function updateConseilOrderAction(
    conseilOrder: TOrder,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "edit:instance")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des conseils"
        }
    }

    const data = OrderSchema(conseilOrder)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides"
        }
    }

    const result = await tryCatch(
        db.transaction(async (tx: DbTx) => {
            for (const item of data) {
                // oxlint-disable-next-line no-await-in-loop -- sequential order updates are intentional
                await tx
                    .update(conseil)
                    .set({ order: item.order })
                    .where(eq(conseil.id, item.id))
            }
        })
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "La mise à jour de l'ordre des conseils a échoué. Veuillez réessayer."
        }
    }

    return { success: true }
}
