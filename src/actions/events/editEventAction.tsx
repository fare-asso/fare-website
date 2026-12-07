import { randomUUID } from "node:crypto"

import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { category as categoryTable } from "@/db/schema/category"
import { event } from "@/db/schema/event"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

interface Event {
    id?: number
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

export async function editEventAction(
    formData: FormData,
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "edit:event")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    // create supabase client
    const supabase = createClient(context)

    // retrieve formdata fields
    const id = formData.get("id")

    const name = formData.get("name")
    const description = formData.get("description")

    const picture = formData.get("picture")
    const previousPath = formData.get("previousPath")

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

    /* Data validation */

    //id
    if (id != null && typeof id === "string") {
        const idStr: string = id.toString()
        const idNumber = Number(idStr)
        if (Number.isNaN(idNumber)) {
            return {
                success: false,
                error: "L'identifiant n'est pas un nombre..."
            }
        } else {
            data.id = idNumber
        }
    } else {
        return {
            success: false,
            error: "L'identifiant de l'évènement n'est pas correct"
        }
    }

    // name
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

    if (picture != null && picture instanceof File) {
        // if there is a new file
        const pictureFile: File = picture
        if (pictureFile.size > 0 && pictureFile.size / (1024 * 1024) <= 10) {
            // valid picture file and size < 10mb
            // TODO : Some Logic to remove previous file from S3 and reupload another one

            // Remove Old Path if its possible
            if (previousPath != null && typeof previousPath === "string") {
                await supabase.storage
                    .from("EventPictures")
                    .remove([previousPath.toString()])
            }

            // Upload new picture
            const response = await supabase.storage
                .from("EventPictures")
                .upload(`${data.name}:${randomUUID()}`, pictureFile)

            if (response.error) {
                // Upload Failed
                console.log(response.error)
                return {
                    success: false,
                    error: "L'upload de l'image à échoué, veuillez réessayer"
                }
            } else {
                // Upload Success
                data.image = response.data.path
            }
        } else if (previousPath != null && typeof previousPath === "string") {
            // keep old picture
            data.image = previousPath.toString()
        } else {
            return {
                success: false,
                error: "L'image n'est pas valide ou la taille de l'image excède 10 mo"
            }
        }
    } else if (previousPath != null && typeof previousPath === "string") {
        data.image = previousPath.toString()
    } else {
        return {
            success: false,
            error: "L'image n'est pas valide ou n'est pas du bon format"
        }
    }

    if (location != null && typeof location === "string") {
        if (location.length > 0) {
            // non null string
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
        data.visibility = false
    }

    // create event record in the DB
    if (!data.name || !data.desc || !data.categoryId || !data.location) {
        return {
            success: false,
            error: "Des champs obligatoires sont manquants"
        }
    }

    const updated = await tryCatch(
        db
            .update(event)
            .set({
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
            .where(eq(event.id, data.id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return {
            success: false,
            error: "La modification de l'évènement à échoué, veuillez réessayer"
        }
    }

    return { success: true }
}
