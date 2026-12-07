import process from "node:process"

import { eq, inArray, notInArray } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

// Specifiers relatifs explicites (`.ts`) : ce fichier est exécuté
// directement par Node (type stripping), qui les exige.
import { loadDbUrl } from "./loadUrl.ts"
import { permissions } from "./permissions.ts"
import { permission } from "./schema/permission.ts"
import { userPermission } from "./schema/userPermission.ts"

const connectionString = loadDbUrl("SUPABASE_POSTGRES_PRISMA_DIRECT_URL")
if (!connectionString) {
    throw new Error("SUPABASE_POSTGRES_PRISMA_DIRECT_URL is not set")
}

const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 5000
})
const db = drizzle({ client: pool })

async function main() {
    console.log("🌱 Seeding permissions...")

    let createdCount = 0
    let updatedCount = 0

    const canonicalNames = permissions.map((p) => p.name)

    for (const permissionSeed of permissions) {
        // oxlint-disable-next-line no-await-in-loop -- sequential seed is fine
        const [existing] = await db
            .select({ id: permission.id })
            .from(permission)
            .where(eq(permission.name, permissionSeed.name))
            .limit(1)

        // oxlint-disable-next-line no-await-in-loop -- sequential seed is fine
        await db
            .insert(permission)
            .values(permissionSeed)
            .onConflictDoUpdate({
                target: permission.name,
                set: {
                    title: permissionSeed.title,
                    category: permissionSeed.category,
                    description: permissionSeed.description
                }
            })

        if (existing) {
            updatedCount++
        } else {
            createdCount++
        }
    }

    console.log(
        `✅ Seeded ${createdCount} new permissions, updated ${updatedCount} existing permissions`
    )

    // Codebase is the source of truth: drop permissions that no longer exist
    // here. Their assignments must go first — the UserPermission FK is Restrict.
    const obsolete = await db
        .select({ id: permission.id })
        .from(permission)
        .where(notInArray(permission.name, canonicalNames))
    const obsoleteIds = obsolete.map((p) => p.id)

    let removedAssignments = 0
    if (obsoleteIds.length > 0) {
        const assignments = await db
            .delete(userPermission)
            .where(inArray(userPermission.permissionId, obsoleteIds))
            .returning({ id: userPermission.id })
        removedAssignments = assignments.length
    }

    const removedPermissions = await db
        .delete(permission)
        .where(notInArray(permission.name, canonicalNames))
        .returning({ id: permission.id })

    console.log(
        `🧹 Removed ${removedPermissions.length} obsolete permissions (${removedAssignments} assignments)`
    )

    console.log(`📊 Total permissions in database: ${permissions.length}`)
}

main()
    .then(async () => {
        await pool.end()
    })
    .catch(async (e) => {
        console.error(e)
        await pool.end()
        process.exit(1)
    })
