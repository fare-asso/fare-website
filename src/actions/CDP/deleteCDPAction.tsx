import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { communiqueDePresse } from "@/db/schema/communiqueDePresse"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function deleteCDPAction(
    { id }: { id: number },
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:cdp")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des communiqués de presse"
        }
    }

    // create supabase client
    const supabase = createClient(context)

    // Delete Record from DB
    const deleted = await tryCatch(
        db
            .delete(communiqueDePresse)
            .where(eq(communiqueDePresse.id, id))
            .returning()
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression du communiqué de presse"
        }
    }
    const [deletedCdpRecord] = deleted.value

    if (deletedCdpRecord == null) {
        return {
            success: false,
            error: "Echec de la suppression du communiqué de presse"
        }
    }

    // remove file from storage
    const { error: err } = await supabase.storage
        .from("communique-de-presse")
        .remove([deletedCdpRecord.filePath])

    if (err) {
        console.error(err.message)
        return {
            success: false,
            error: "Echec de la suppression du communiqué de presse dans le stockage"
        }
    }

    return { success: true }
}
