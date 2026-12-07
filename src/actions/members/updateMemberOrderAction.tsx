import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db, type DbTx } from "@/db"
import { member } from "@/db/schema/member"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

interface MemberOrder {
    id: number
    order: number
}

export async function updateMemberOrderAction(
    memberOrder: MemberOrder[],
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "edit:member")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des membres"
        }
    }

    // Update all members' order in a transaction
    const result = await tryCatch(
        db.transaction(async (tx: DbTx) => {
            for (const item of memberOrder) {
                // oxlint-disable-next-line no-await-in-loop -- sequential order updates are intentional
                await tx
                    .update(member)
                    .set({ order: item.order })
                    .where(eq(member.id, item.id))
            }
        })
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "La mise à jour de l'ordre des membres a échoué. Veuillez réessayer."
        }
    }

    return { success: true }
}
