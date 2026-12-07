import type { Permission, User, UserPermission } from "@/db/schema"

export type UserWithPermissions = User & {
    permissions: (UserPermission & {
        permission: Permission
    })[]
}
