import { randomUUID } from "node:crypto"

import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { category as categoryTable } from "@/db/schema/category"
import { event } from "@/db/schema/event"
import { hasPermission } from "@/helpers/permissions"
import { sanitizeString } from "@/helpers/string"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

interface Event {
    name?: string
    desc?: string
    image?: string
    startTime?: Date
    endTime?: Date
    location?: string
    categoryId?: number
    creatorId?: number
    visibility?: boolean
}

export async function createEventAction(
    formData: FormData,
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "create:event")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    // instantiate supabase client
    const supabase = createClient(context)

    // retrieve form data fields
    const name = formData.get("name")
    const description = formData.get("description")
    const picture = formData.get("picture")
    const location = formData.get("location")
    const category = formData.get("category")

    const startDate = formData.get("startDate")
    const startHour = formData.get("startHour")
    const startMinute = formData.get("startMinute")

    const endDate = formData.get("endDate")
    const endHour = formData.get("endHour")
    const endMinute = formData.get("endMinute")

    const visibility = formData.get("visibility")

    // create a temp variable to gradually store each data after their validation
    const data: Event = {}

    /* Data Validation */

    // check name validity
    if (name != null && typeof name === "string") {
        const nameStr: string = name.toString()
        if (nameStr.length < 3) {
            return {
                success: false,
                error: "La longueur du nom doit être supérieure à 3 caractères"
            }
        } else data.name = nameStr
    } else {
        return {
            success: false,
            error: "Le nom n'est pas valide ou n'est pas du bon format"
        }
    }

    // check description validity
    if (description != null && typeof description === "string") {
        const descriptionStr: string = description.toString()
        if (descriptionStr.length < 10) {
            return {
                success: false,
                error: "La longueur de la description doit être supérieure à 10 caractères"
            }
        } else data.desc = descriptionStr
    } else {
        return {
            success: false,
            error: "La description n'est pas valide ou n'est pas du bon format"
        }
    }

    // check location validity
    if (location != null && typeof location === "string") {
        if (location.length > 0) {
            // non null string

            // location is a stringified JSON
            data.location = location.toString()
        } else {
            return { success: false, error: "Lieu non-valide" }
        }
    } else {
        return {
            success: false,
            error: "Le lieu n'est pas valide ou n'est pas du bon format"
        }
    }

    // check category validity
    if (category != null && typeof category === "string") {
        const categoryStr: string = category.toString()

        // Retrives the category record; an empty result means the
        // category does not exist
        const found = await tryCatch(
            db
                .select({ id: categoryTable.id })
                .from(categoryTable)
                .where(eq(categoryTable.name, categoryStr))
                .limit(1)
        )
        if (!found.success) {
            captureActionError(found.error)
            return {
                success: false,
                error: "Une erreur à eu lieu lors de la récupération de la catégorie"
            }
        }
        const foundCategory = found.value[0] ?? null
        if (foundCategory == null) {
            return {
                success: false,
                error: `La catégorie ${categoryStr} n'existe pas`
            }
        }
        data.categoryId = foundCategory.id
    } else {
        return {
            success: false,
            error: "La catégorie n'est pas valide ou n'est pas du bon format"
        }
    }

    // Event Start Time
    if (
        startDate != null &&
        typeof startDate === "string" &&
        startHour != null &&
        startMinute != null
    ) {
        const startDateStr: string = startDate.toString()
        const startHourStr: string = startHour.toString()
        const startMinuteStr: string = startMinute.toString()
        if (
            Number.isNaN(Number(startHourStr)) ||
            Number.isNaN(Number(startMinuteStr))
        ) {
            return {
                success: false,
                error: "L'heure ou les minutes de départ ne sont pas sous le bon format"
            }
        }
        const parsedDate: Date = new Date(Date.parse(startDateStr))
        parsedDate.setHours(Number(startHourStr))
        parsedDate.setMinutes(Number(startMinuteStr))
        data.startTime = parsedDate
    } else {
        return {
            success: false,
            error: "La date ou l'heure de départ ne sont correctes"
        }
    }

    // Event End Time
    if (
        endDate != null &&
        typeof endDate === "string" &&
        endHour != null &&
        endMinute != null
    ) {
        const endDateStr: string = endDate.toString()
        const endHourStr: string = endHour.toString()
        const endMinuteStr: string = endMinute.toString()
        if (
            Number.isNaN(Number(endHourStr)) ||
            Number.isNaN(Number(endMinuteStr))
        ) {
            return {
                success: false,
                error: "L'heure ou les minutes de fin ne sont pas sous le bon format"
            }
        }
        const parsedDate: Date = new Date(Date.parse(endDateStr))
        parsedDate.setHours(Number(endHourStr))
        parsedDate.setMinutes(Number(endMinuteStr))
        data.endTime = parsedDate
    } else {
        return {
            success: false,
            error: "La date ou l'heure de fin ne sont pas correctes"
        }
    }

    // check visibility validity
    if (visibility != null && typeof visibility === "string") {
        const visibilityStr: string = visibility.toString()
        switch (visibilityStr) {
            case "on":
                data.visibility = true
                break
            case "off":
                data.visibility = false
                break
            default:
                return { success: false, error: "Wrong type of visibility" }
        }
    } else {
        // false if null
        data.visibility = false
    }

    // check picture validity and size
    if (picture != null && picture instanceof File) {
        const pictureFile: File = picture
        if (pictureFile.size > 0 && pictureFile.size / (1024 * 1024) <= 10) {
            // valid picture file and size < 10mb
            // Some Logic to upload file to S3 and get its path
            const res = await supabase.storage
                .from("EventPictures")
                .upload(
                    `${sanitizeString(data.name)}:${randomUUID()}`,
                    pictureFile
                )

            if (res.error) {
                // Upload Failed
                console.log(res.error)
                return {
                    success: false,
                    error: "L'upload de l'image à échoué, veuillez réessayer"
                }
            } else {
                // Upload Success
                data.image = res.data.path
            }
        } else {
            return {
                success: false,
                error: "L'image n'est pas valide ou la taille de l'image excède 10 mo"
            }
        }
    } else {
        return {
            success: false,
            error: "L'image n'est pas valide ou n'est pas du bon format"
        }
    }

    // Validate required fields before database insert
    if (!data.name || !data.desc || !data.categoryId || !data.location) {
        return {
            success: false,
            error: "Des champs obligatoires sont manquants"
        }
    }

    // create event record in the DB
    const created = await tryCatch(
        db.insert(event).values({
            name: data.name,
            desc: data.desc,
            categoryId: data.categoryId,
            image: data.image,
            startTime: data.startTime,
            endTime: data.endTime,
            location: data.location,
            creatorId: user.id,
            visibility: data.visibility
        })
    )
    if (!created.success) {
        captureActionError(created.error)
        const cleanup = await supabase.storage
            .from("EventPictures")
            .remove([data.image])
        if (cleanup.error) {
            console.error(
                "Failed to delete the previously uploaded picture on the storage"
            )
        }
        return {
            success: false,
            error: "La création de l'évènement à échoué, veuillez réessayer"
        }
    }

    return { success: true }
}
