import type { ActionAPIContext } from "astro:actions"

import { db } from "@/db"
import type { BagadAssoTicket } from "@/db/schema"
import { bagadAssoTicket } from "@/db/schema/bagadAssoTicket"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function fetchBagadCalendar(): Promise<BagadAssoTicket[] | null> {
    const tickets = await tryCatch(db.select().from(bagadAssoTicket))
    if (!tickets.success) {
        captureActionError(tickets.error)
        return null
    }
    return tickets.value
}

export async function listCalendarAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<BagadAssoTicket[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:bagad-asso")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const tickets = await fetchBagadCalendar()
    if (!tickets) {
        return { success: false, error: "Échec du chargement du calendrier." }
    }
    return { success: true, value: tickets }
}
