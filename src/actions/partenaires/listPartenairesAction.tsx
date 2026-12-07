import type { ActionAPIContext } from "astro:actions"
import { asc } from "drizzle-orm"

import { db } from "@/db"
import { partenaire, type Partenaire } from "@/db/schema/partenaire"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { StorageUtils } from "@/helpers/supabase/storageUtils"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export type PartenaireWithLogo = {
    partenaire: Partenaire
    logoUrl: string
}

export async function fetchPartenaires(): Promise<PartenaireWithLogo[] | null> {
    const storage = new StorageUtils()
    const partenaires = await tryCatch(
        db.select().from(partenaire).orderBy(asc(partenaire.name))
    )
    if (!partenaires.success) {
        captureActionError(partenaires.error)
        return null
    }
    return partenaires.value.map((partenaire) => ({
        partenaire,
        logoUrl: storage
            .from("partner-pictures")
            .getPublicUrl(partenaire.logoPath)
    }))
}

export async function listPartenairesAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<PartenaireWithLogo[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:partner")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const partenaires = await fetchPartenaires()
    if (!partenaires) {
        return {
            success: false,
            error: "Échec du chargement des partenaires."
        }
    }
    return { success: true, value: partenaires }
}
