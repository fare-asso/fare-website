import type { ActionAPIContext } from "astro:actions"
import { desc } from "drizzle-orm"

import { db } from "@/db"
import {
    communiqueDePresse,
    type PresseType
} from "@/db/schema/communiqueDePresse"
import type { LinkCategory } from "@/db/schema/linkCategory"
import type { LinkItem } from "@/db/schema/linkItem"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { StorageUtils } from "@/helpers/supabase/storageUtils"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

type CategoryWithLinks = LinkCategory & { liens: LinkItem[] }

type LinkFile = { url: string; name: string; type: PresseType }

export type LinksData = {
    categories: CategoryWithLinks[]
    files: Partial<Record<PresseType, LinkFile[]>>
}

export async function fetchLinks(): Promise<LinksData | null> {
    const storage = new StorageUtils()

    const [categoriesResult, filesResult] = await Promise.all([
        tryCatch(
            db.query.linkCategory.findMany({
                with: { liens: { orderBy: { order: "asc" } } },
                orderBy: { order: "asc" }
            })
        ),
        tryCatch(
            db
                .select()
                .from(communiqueDePresse)
                .orderBy(desc(communiqueDePresse.createdAt))
        )
    ])

    if (!categoriesResult.success) {
        captureActionError(categoriesResult.error)
        return null
    }
    if (!filesResult.success) {
        captureActionError(filesResult.error)
    }

    const allFiles = (filesResult.success ? filesResult.value : []).map(
        (file) => ({
            url: storage
                .from("communique-de-presse")
                .getPublicUrl(file.filePath, false),
            name: file.name,
            type: file.type
        })
    )

    return {
        categories: categoriesResult.value,
        files: { ...Object.groupBy(allFiles, ({ type }) => type) }
    }
}

export async function listLinksAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<LinksData>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:liens")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const links = await fetchLinks()
    if (!links) {
        return { success: false, error: "Échec du chargement des liens." }
    }
    return { success: true, value: links }
}
