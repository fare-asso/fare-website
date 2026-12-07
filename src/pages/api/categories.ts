import type { APIRoute } from "astro"

import { db } from "@/db"
import { category } from "@/db/schema"

interface Category {
    id: number
    name: string
}

export const GET: APIRoute = async ({ locals }) => {
    const categories: Category[] = await db
        .select({ id: category.id, name: category.name })
        .from(category)

    locals.log.set({ resultCount: categories.length })

    return Response.json({ categories })
}
