import type { ActionAPIContext } from "astro:actions"

import { db } from "@/db"
import type { Instance } from "@/db/schema/instance"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { StorageUtils } from "@/helpers/supabase/storageUtils"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export type InstanceWithLogo = {
    instance: Omit<Instance, "logoPaths"> & {
        logoPaths: string[]
        _count: { conseils: number }
    }
    logoUrls: string[]
}

export async function fetchInstances(): Promise<InstanceWithLogo[] | null> {
    const storage = new StorageUtils()
    const instances = await tryCatch(
        db.query.instance.findMany({
            with: { conseils: { columns: { id: true } } },
            orderBy: { order: "asc" }
        })
    )
    if (!instances.success) {
        captureActionError(instances.error)
        return null
    }
    return instances.value.map(({ conseils, ...instance }) => ({
        instance: {
            ...instance,
            // la colonne Drizzle est nullable là où Prisma la garantissait
            // non nulle : normaliser pour conserver le contrat du payload
            logoPaths: instance.logoPaths ?? [],
            _count: { conseils: conseils.length }
        },
        logoUrls: (instance.logoPaths ?? []).map((path) =>
            storage.from("instance-pictures").getPublicUrl(path)
        )
    }))
}

export async function listInstancesAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<InstanceWithLogo[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:elus")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const instances = await fetchInstances()
    if (!instances) {
        return { success: false, error: "Échec du chargement des instances." }
    }
    return { success: true, value: instances }
}
