import { pgTable, serial, text } from "drizzle-orm/pg-core"

export const assistanceConfig = pgTable("AssistanceConfig", {
    id: serial().primaryKey(),
    recipientEmail: text().default("defense-des-droits@fare-asso.fr").notNull(),
    delay: text().default("48h").notNull()
})

export type AssistanceConfig = typeof assistanceConfig.$inferSelect
export type NewAssistanceConfig = typeof assistanceConfig.$inferInsert
