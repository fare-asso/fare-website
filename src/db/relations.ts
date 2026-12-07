import { defineRelations } from "drizzle-orm"

import * as schema from "./schema"

/**
 * App-level relations (no DDL impact — see the Drizzle relations docs).
 * Keys mirror the relation names the Prisma schema used, so call sites
 * keep their shape (`with: { permissions: { with: { permission: true } } }`).
 */
export const relations = defineRelations(schema, (r) => ({
    adhesion: {
        linkedAssociation: r.one.association({
            from: r.adhesion.id,
            to: r.association.adhesionId
        })
    },
    association: {
        representative: r.one.user({
            from: r.association.representativeId,
            to: r.user.id
        }),
        adhesion: r.one.adhesion({
            from: r.association.adhesionId,
            to: r.adhesion.id
        })
    },
    user: {
        association: r.one.association({
            from: r.user.id,
            to: r.association.representativeId
        }),
        createdEvents: r.many.event({
            from: r.user.id,
            to: r.event.creatorId
        }),
        permissions: r.many.userPermission({
            from: r.user.id,
            to: r.userPermission.userId
        })
    },
    userPermission: {
        user: r.one.user({
            from: r.userPermission.userId,
            to: r.user.id,
            optional: false
        }),
        permission: r.one.permission({
            from: r.userPermission.permissionId,
            to: r.permission.id,
            optional: false
        })
    },
    permission: {
        users: r.many.userPermission({
            from: r.permission.id,
            to: r.userPermission.permissionId
        })
    },
    category: {
        events: r.many.event({
            from: r.category.id,
            to: r.event.categoryId
        })
    },
    event: {
        category: r.one.category({
            from: r.event.categoryId,
            to: r.category.id,
            optional: false
        }),
        createdBy: r.one.user({
            from: r.event.creatorId,
            to: r.user.id,
            optional: false
        })
    },
    instance: {
        conseils: r.many.conseil({
            from: r.instance.id,
            to: r.conseil.instanceId
        })
    },
    conseil: {
        instance: r.one.instance({
            from: r.conseil.instanceId,
            to: r.instance.id,
            optional: false
        }),
        elus: r.many.elu({
            from: r.conseil.id,
            to: r.elu.conseilId
        })
    },
    elu: {
        conseil: r.one.conseil({
            from: r.elu.conseilId,
            to: r.conseil.id,
            optional: false
        })
    },
    linkCategory: {
        liens: r.many.linkItem({
            from: r.linkCategory.id,
            to: r.linkItem.categoryId
        })
    },
    linkItem: {
        category: r.one.linkCategory({
            from: r.linkItem.categoryId,
            to: r.linkCategory.id,
            optional: false
        })
    },
    bagadAssoTicket: {
        equipments: r.many.bagadAssoTicketEquipment({
            from: r.bagadAssoTicket.id,
            to: r.bagadAssoTicketEquipment.ticketId
        })
    },
    bagadAssoTicketEquipment: {
        ticket: r.one.bagadAssoTicket({
            from: r.bagadAssoTicketEquipment.ticketId,
            to: r.bagadAssoTicket.id,
            optional: false
        }),
        equipment: r.one.bagadAssoEquipment({
            from: r.bagadAssoTicketEquipment.equipmentId,
            to: r.bagadAssoEquipment.id,
            optional: false
        })
    },
    bagadAssoEquipment: {
        tickets: r.many.bagadAssoTicketEquipment({
            from: r.bagadAssoEquipment.id,
            to: r.bagadAssoTicketEquipment.equipmentId
        })
    }
}))
