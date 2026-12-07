import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { bagadAssoTicket } from "@/db/schema/bagadAssoTicket"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function deleteBagadAssoTicketAction(
    ticketId: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:bagad-ticket")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const result = await tryCatch(
        db
            .update(bagadAssoTicket)
            .set({ deleted: new Date() })
            .where(eq(bagadAssoTicket.id, ticketId))
    )
    if (!result.success) {
        captureActionError(result.error)
        return { success: false, error: "Echec de la suppression du ticket" }
    }

    return { success: true }
}
