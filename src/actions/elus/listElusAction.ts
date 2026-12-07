import type { ActionAPIContext } from "astro:actions"

import { db } from "@/db"
import type { Conseil } from "@/db/schema/conseil"
import type { Elu } from "@/db/schema/elu"
import type { Instance } from "@/db/schema/instance"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export type InstanceTree = Omit<Instance, "logoPaths"> & {
    logoPaths: string[]
    conseils: (Conseil & { elus: Elu[] })[]
}

export async function fetchElus(): Promise<InstanceTree[] | null> {
    const instances = await tryCatch(
        db.query.instance.findMany({
            with: {
                conseils: {
                    orderBy: { order: "asc" },
                    with: {
                        elus: {
                            where: { deletedAt: { isNull: true } },
                            orderBy: { order: "asc" }
                        }
                    }
                }
            },
            orderBy: { order: "asc" }
        })
    )
    if (!instances.success) {
        captureActionError(instances.error)
        return null
    }
    // la colonne Drizzle est nullable là où Prisma la garantissait non
    // nulle : normaliser pour conserver le contrat historique du payload
    return instances.value.map((instance) => ({
        ...instance,
        logoPaths: instance.logoPaths ?? []
    }))
}

export async function listElusAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<InstanceTree[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:elus")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const instances = await fetchElus()
    if (!instances) {
        return { success: false, error: "Échec du chargement des élu·es." }
    }
    return { success: true, value: instances }
}
