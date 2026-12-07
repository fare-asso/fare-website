import { sql } from "drizzle-orm"
import {
    pgTable,
    pgPolicy,
    index,
    serial,
    text,
    integer,
    uniqueIndex,
    foreignKey
} from "drizzle-orm/pg-core"

// `.ts` specifiers : chargé directement par Node via `src/db/seed.ts`
// (type stripping), qui exige des extensions explicites.
import { permission } from "./permission.ts"
import { user } from "./user.ts"

export const userPermission = pgTable.withRLS(
    "UserPermission",
    {
        id: serial().primaryKey(),
        userId: text().notNull(),
        permissionId: integer().notNull()
    },
    (table) => [
        foreignKey({
            name: "UserPermission_permissionId_fkey",
            columns: [table.permissionId],
            foreignColumns: [permission.id]
        })
            .onDelete("restrict")
            .onUpdate("cascade"),
        foreignKey({
            name: "UserPermission_userId_fkey",
            columns: [table.userId],
            foreignColumns: [user.id]
        })
            .onDelete("restrict")
            .onUpdate("cascade"),
        index("UserPermission_permissionId_idx").using(
            "btree",
            table.permissionId.asc().nullsLast()
        ),
        uniqueIndex("UserPermission_userId_permissionId_key").using(
            "btree",
            table.userId.asc().nullsLast(),
            table.permissionId.asc().nullsLast()
        ),
        pgPolicy("ADMINs can delete permissions", {
            for: "delete",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can insert permissions", {
            for: "insert",
            to: ["authenticated"],
            withCheck: sql`( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission)`
        }),
        pgPolicy("ADMINs can update permissions", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission)`
        }),
        pgPolicy("Users can read own permissions", {
            for: "select",
            to: ["authenticated"],
            using: sql`(("userId" = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission))`
        })
    ]
)

export type UserPermission = typeof userPermission.$inferSelect
export type NewUserPermission = typeof userPermission.$inferInsert
