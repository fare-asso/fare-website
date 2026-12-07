import type { ActionAPIContext } from "astro:actions"
import { desc } from "drizzle-orm"

import { db } from "@/db"
import {
    communiqueDePresse,
    type CommuniqueDePresse
} from "@/db/schema/communiqueDePresse"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { StorageUtils } from "@/helpers/supabase/storageUtils"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export type CDPWithUrls = {
    cdp: CommuniqueDePresse
    url: string
    dlUrl: string
}

export async function fetchCDP(): Promise<CDPWithUrls[] | null> {
    const su = new StorageUtils()
    const communiques = await tryCatch(
        db
            .select()
            .from(communiqueDePresse)
            .orderBy(desc(communiqueDePresse.createdAt))
            .limit(32)
    )
    if (!communiques.success) {
        captureActionError(communiques.error)
        return null
    }
    return communiques.value.map((cdp) => ({
        cdp,
        url: su.from("communique-de-presse").getPublicUrl(cdp.filePath),
        dlUrl: su.from("communique-de-presse").getPublicUrl(cdp.filePath, true)
    }))
}

export async function listCDPAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<CDPWithUrls[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:presse")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const cdp = await fetchCDP()
    if (!cdp) {
        return { success: false, error: "Échec du chargement des communiqués." }
    }
    return { success: true, value: cdp }
}
