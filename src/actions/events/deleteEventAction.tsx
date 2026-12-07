import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { event } from "@/db/schema/event"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function deleteEventAction(
    { eventId }: { eventId: number },
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:event")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    // create supabase client
    const supabase = createClient(context)

    // fetch the event's stored image path
    const eventResult = await tryCatch(
        db
            .select({ image: event.image })
            .from(event)
            .where(eq(event.id, eventId))
            .limit(1)
    )
    if (!eventResult.success) {
        captureActionError(eventResult.error)
        return {
            success: false,
            error: "Echec de la suppression de l'évènement"
        }
    }

    // remove the image from the storage if there is one
    const imagePath = eventResult.value[0]?.image
    if (imagePath) {
        const res = await supabase.storage
            .from("EventPictures")
            .remove([imagePath])

        if (res.error) {
            captureActionError(res.error)
            return {
                success: false,
                error: "Echec de la suppression de l'image de l'évènement"
            }
        }
    }

    const deleted = await tryCatch(
        db.delete(event).where(eq(event.id, eventId))
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression de l'évènement"
        }
    }

    return { success: true }
}
