import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"

import { saveAssistanceConfig } from "@/helpers/assistanceConfig"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

const ConfigInput = type({
    recipientEmail: "string.email >= 1",
    delay: "string >= 1"
})

export async function updateAssistanceConfig(
    input: {
        recipientEmail: string
        delay: string
    },
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "access:defense-droits")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier cette configuration"
        }
    }

    const data = ConfigInput(input)
    if (data instanceof type.errors) {
        return { success: false, error: data.summary }
    }

    // The advisory lock inside `saveAssistanceConfig` serializes concurrent
    // first writes, so two parallel requests can never create two rows.
    const upserted = await tryCatch(saveAssistanceConfig(data))
    if (!upserted.success) {
        captureActionError(upserted.error)
        return {
            success: false,
            error: "Échec de l'enregistrement de la configuration."
        }
    }

    return { success: true }
}
