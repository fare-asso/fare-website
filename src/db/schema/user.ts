import { sql } from "drizzle-orm"
import {
    pgEnum,
    pgTable,
    pgPolicy,
    index,
    text,
    timestamp,
    uniqueIndex
} from "drizzle-orm/pg-core"

export const role = pgEnum("Role", ["ADMIN"])

export const user = pgTable.withRLS(
    "User",
    {
        id: text().primaryKey(),
        name: text(),
        image: text(),
        createdAt: timestamp({ precision: 3 })
            .default(sql`CURRENT_TIMESTAMP`)
            .notNull(),
        role: role().default("ADMIN").notNull(),
        email: text().notNull(),
        deletedAt: timestamp({ precision: 3 }),
        calendarToken: text()
    },
    (table) => [
        index("idx_user_role_active")
            .using("btree", table.role.asc().nullsLast())
            .where(sql`("deletedAt" IS NULL)`),
        uniqueIndex("User_calendarToken_key").using(
            "btree",
            table.calendarToken.asc().nullsLast()
        ),
        pgPolicy("ADMINs can update users", {
            for: "update",
            to: ["authenticated"],
            using: sql`( SELECT private.has_permission('edit:user'::text) AS has_permission)`,
            withCheck: sql`( SELECT private.has_permission('edit:user'::text) AS has_permission)`
        }),
        pgPolicy("Users can read own profile", {
            for: "select",
            to: ["authenticated"],
            using: sql`((id = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_permission('access:users'::text) AS has_permission))`
        })
    ]
)

export type User = typeof user.$inferSelect
export type NewUser = typeof user.$inferInsert
export type Role = (typeof role.enumValues)[number]
