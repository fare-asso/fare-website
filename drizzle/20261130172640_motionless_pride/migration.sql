-- Current sql file was generated after introspecting the database
-- If you want to run this migration please uncomment this code before executing migrations
/*
CREATE TYPE "PresseType" AS ENUM('CDP', 'DDP');--> statement-breakpoint
CREATE TYPE "Role" AS ENUM('ADMIN');--> statement-breakpoint
CREATE TABLE "Adhesion" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"association" text NOT NULL,
	"folderPath" text NOT NULL,
	"adresseAdministrative" text DEFAULT '' NOT NULL,
	"archived" timestamp(3),
	"bureau" jsonb,
	"college" text DEFAULT '' NOT NULL,
	"dateAG" timestamp(3),
	"email" text DEFAULT '' NOT NULL,
	"nomComplet" text DEFAULT '' NOT NULL,
	"nombreAdherents" integer DEFAULT 0 NOT NULL,
	"nombreEtudiantsRepresentes" integer DEFAULT 0 NOT NULL,
	"objetPrincipal" text DEFAULT '' NOT NULL,
	"sigle" text DEFAULT '' NOT NULL,
	"telephoneFixe" text,
	"telephonePortable" text DEFAULT '' NOT NULL,
	"bilanFinancierPath" text,
	"engagementCotisation" boolean DEFAULT false NOT NULL,
	"extraitPVPath" text DEFAULT '' NOT NULL,
	"filiere" text DEFAULT '' NOT NULL,
	"lettreEngagementPath" text,
	"logoPath" text DEFAULT '' NOT NULL,
	"numeroSalle" text DEFAULT '' NOT NULL,
	"recepissePath" text DEFAULT '' NOT NULL,
	"reglementInterieurPath" text,
	"siegeSocial" text DEFAULT '' NOT NULL,
	"statutsPath" text DEFAULT '' NOT NULL,
	"photosPaths" text[]
);
--> statement-breakpoint
ALTER TABLE "Adhesion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "AssistanceConfig" (
	"id" serial PRIMARY KEY,
	"recipientEmail" text DEFAULT 'defense-des-droits@fare-asso.fr' NOT NULL,
	"delay" text DEFAULT '48h' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Association" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"major" text NOT NULL,
	"desc" text NOT NULL,
	"location" text NOT NULL,
	"discord" text,
	"facebook" text,
	"instagram" text,
	"logoPath" text NOT NULL,
	"twitter" text,
	"website" text,
	"birthdate" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"representativeId" text,
	"email" text DEFAULT '' NOT NULL,
	"officePath" text,
	"adhesionId" integer,
	"approved" timestamp(3)
);
--> statement-breakpoint
ALTER TABLE "Association" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "BagadAssoEquipment" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"imagePath" text,
	"deposit" double precision DEFAULT 0 NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"deletedAt" timestamp(3),
	"category" text
);
--> statement-breakpoint
ALTER TABLE "BagadAssoEquipment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "BagadAssoSuggestion" (
	"id" serial PRIMARY KEY,
	"equipmentName" text NOT NULL,
	"equipmentType" text NOT NULL,
	"referenceUrl" text,
	"associationName" text NOT NULL,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"position" text NOT NULL,
	"contactEmail" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"creationDate" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"archived" timestamp(3)
);
--> statement-breakpoint
CREATE TABLE "BagadAssoTicket" (
	"id" serial PRIMARY KEY,
	"association" text NOT NULL,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"phoneNumber" text,
	"eventName" text NOT NULL,
	"eventType" text NOT NULL,
	"eventDate" timestamp(3) NOT NULL,
	"eventAddr" text NOT NULL,
	"estimatedParticipants" integer DEFAULT 0 NOT NULL,
	"creationDate" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"associationEmail" text NOT NULL,
	"representativeEmail" text NOT NULL,
	"deleted" timestamp(3),
	"position" text DEFAULT '' NOT NULL,
	"eventEndDate" timestamp(3),
	"validated" timestamp(3),
	"equipmentRevision" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "BagadAssoTicket" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "BagadAssoTicketEquipment" (
	"ticketId" integer,
	"equipmentId" integer,
	"requestedQuantity" integer NOT NULL,
	"allocatedQuantity" integer NOT NULL,
	"includedInContract" boolean DEFAULT false,
	CONSTRAINT "BagadAssoTicketEquipment_pkey" PRIMARY KEY("ticketId","equipmentId")
);
--> statement-breakpoint
CREATE TABLE "BTPTutorApplication" (
	"id" serial PRIMARY KEY,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"email" text NOT NULL,
	"major" text NOT NULL,
	"studyYear" text NOT NULL,
	"mlPath" text NOT NULL,
	"cvPath" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"archived" timestamp(3)
);
--> statement-breakpoint
ALTER TABLE "BTPTutorApplication" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "BTPTutorQuestion" (
	"id" serial PRIMARY KEY,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"major" text NOT NULL,
	"studyYear" text NOT NULL,
	"question" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"email" text NOT NULL,
	"archived" timestamp(3)
);
--> statement-breakpoint
ALTER TABLE "BTPTutorQuestion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "Category" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Category" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "CommuniqueDePresse" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"filePath" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"size" integer DEFAULT 0 NOT NULL,
	"type" "PresseType" DEFAULT 'CDP'::"PresseType" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "CommuniqueDePresse" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "Conseil" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"description" text,
	"order" integer DEFAULT 0 NOT NULL,
	"instanceId" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Elu" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"position" text NOT NULL,
	"description" text,
	"order" integer DEFAULT 0 NOT NULL,
	"deletedAt" timestamp(3),
	"conseilId" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Event" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"image" text NOT NULL,
	"desc" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"startTime" timestamp(3) NOT NULL,
	"endTime" timestamp(3) NOT NULL,
	"location" text NOT NULL,
	"categoryId" integer NOT NULL,
	"creatorId" text NOT NULL,
	"visibility" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "Instance" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"contactEmail" text NOT NULL,
	"description" text,
	"logoPaths" text[] DEFAULT ARRAY[]::text[],
	"order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "LinkCategory" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "LinkItem" (
	"id" serial PRIMARY KEY,
	"label" text NOT NULL,
	"url" text NOT NULL,
	"order" integer DEFAULT 0 NOT NULL,
	"categoryId" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "LocationCache" (
	"id" serial PRIMARY KEY,
	"query" text NOT NULL,
	"response" jsonb[],
	"lastAccessedAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
ALTER TABLE "LocationCache" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "Member" (
	"id" serial PRIMARY KEY,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"email" text NOT NULL,
	"facebookUrl" text,
	"instagramUrl" text,
	"twitterUrl" text,
	"picturePath" text NOT NULL,
	"position" text DEFAULT 'membre actif' NOT NULL,
	"order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "Partenaire" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"logoPath" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Permission" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"description" text,
	"category" text DEFAULT '' NOT NULL,
	"title" text DEFAULT 'Permission' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Permission" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "Remboursement" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"archived" timestamp(3),
	"demandeur" text NOT NULL,
	"association" text,
	"prenom" text NOT NULL,
	"nom" text NOT NULL,
	"email" text NOT NULL,
	"telephone" text NOT NULL,
	"type" text NOT NULL,
	"dateVoyage" timestamp(3),
	"depart" text,
	"arrivee" text,
	"personnes" text,
	"objet" text,
	"montantTTC" text,
	"folderPath" text NOT NULL,
	"ribPath" text NOT NULL,
	"justificatifsPaths" text[] DEFAULT ARRAY[]::text[],
	"piecesMetroBusPaths" text[] DEFAULT ARRAY[]::text[],
	"justificatifsPassagersPaths" text[] DEFAULT ARRAY[]::text[]
);
--> statement-breakpoint
CREATE TABLE "User" (
	"id" text PRIMARY KEY,
	"name" text,
	"image" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"role" "Role" DEFAULT 'ADMIN'::"Role" NOT NULL,
	"email" text NOT NULL,
	"deletedAt" timestamp(3),
	"calendarToken" text
);
--> statement-breakpoint
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "UserPermission" (
	"id" serial PRIMARY KEY,
	"userId" text NOT NULL,
	"permissionId" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "UserPermission" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "Association_adhesionId_key" ON "Association" ("adhesionId");--> statement-breakpoint
CREATE UNIQUE INDEX "Association_representativeId_key" ON "Association" ("representativeId");--> statement-breakpoint
CREATE INDEX "BagadAssoTicketEquipment_equipmentId_idx" ON "BagadAssoTicketEquipment" ("equipmentId");--> statement-breakpoint
CREATE UNIQUE INDEX "Category_name_key" ON "Category" ("name");--> statement-breakpoint
CREATE INDEX "Conseil_instanceId_idx" ON "Conseil" ("instanceId");--> statement-breakpoint
CREATE INDEX "Elu_conseilId_idx" ON "Elu" ("conseilId");--> statement-breakpoint
CREATE INDEX "Event_categoryId_idx" ON "Event" ("categoryId");--> statement-breakpoint
CREATE INDEX "Event_creatorId_idx" ON "Event" ("creatorId");--> statement-breakpoint
CREATE INDEX "idx_event_visibility" ON "Event" ("visibility") WHERE (visibility = true);--> statement-breakpoint
CREATE INDEX "idx_user_role_active" ON "User" ("role") WHERE ("deletedAt" IS NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "User_calendarToken_key" ON "User" ("calendarToken");--> statement-breakpoint
CREATE INDEX "LinkItem_categoryId_idx" ON "LinkItem" ("categoryId");--> statement-breakpoint
CREATE UNIQUE INDEX "LocationCache_query_key" ON "LocationCache" ("query");--> statement-breakpoint
CREATE UNIQUE INDEX "Permission_name_key" ON "Permission" ("name");--> statement-breakpoint
CREATE INDEX "UserPermission_permissionId_idx" ON "UserPermission" ("permissionId");--> statement-breakpoint
CREATE UNIQUE INDEX "UserPermission_userId_permissionId_key" ON "UserPermission" ("userId","permissionId");--> statement-breakpoint
ALTER TABLE "Association" ADD CONSTRAINT "Association_adhesionId_fkey" FOREIGN KEY ("adhesionId") REFERENCES "Adhesion"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Association" ADD CONSTRAINT "Association_representativeId_fkey" FOREIGN KEY ("representativeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Event" ADD CONSTRAINT "Event_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Event" ADD CONSTRAINT "Event_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Conseil" ADD CONSTRAINT "Conseil_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Elu" ADD CONSTRAINT "Elu_conseilId_fkey" FOREIGN KEY ("conseilId") REFERENCES "Conseil"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "LinkItem" ADD CONSTRAINT "LinkItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LinkCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "BagadAssoTicketEquipment" ADD CONSTRAINT "BagadAssoTicketEquipment_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "BagadAssoEquipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "BagadAssoTicketEquipment" ADD CONSTRAINT "BagadAssoTicketEquipment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "BagadAssoTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
CREATE POLICY "ADMINs can delete adhesions" ON "Adhesion" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.has_permission('access:adhesions'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can update adhesions" ON "Adhesion" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('access:adhesions'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('access:adhesions'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs with permission can read adhesions" ON "Adhesion" AS PERMISSIVE FOR SELECT TO "authenticated" USING (( SELECT private.has_permission('access:adhesions'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Anyone can submit adhesion" ON "Adhesion" AS PERMISSIVE FOR INSERT TO "anon", "authenticated" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete associations" ON "Association" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can insert associations" ON "Association" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can update associations" ON "Association" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "Anyone can read associations" ON "Association" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete equipment" ON "BagadAssoEquipment" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can insert equipment" ON "BagadAssoEquipment" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can update equipment" ON "BagadAssoEquipment" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Anyone can read equipment" ON "BagadAssoEquipment" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete tickets" ON "BagadAssoTicket" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can update tickets" ON "BagadAssoTicket" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs with permission can read tickets" ON "BagadAssoTicket" AS PERMISSIVE FOR SELECT TO "authenticated" USING (( SELECT private.has_permission('access:bagad-asso'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Anyone can submit ticket" ON "BagadAssoTicket" AS PERMISSIVE FOR INSERT TO "anon", "authenticated" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete applications" ON "BTPTutorApplication" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.has_permission('access:btp'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can update applications" ON "BTPTutorApplication" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('access:btp'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('access:btp'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs with permission can read applications" ON "BTPTutorApplication" AS PERMISSIVE FOR SELECT TO "authenticated" USING (( SELECT private.has_permission('access:btp'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Anyone can submit application" ON "BTPTutorApplication" AS PERMISSIVE FOR INSERT TO "anon", "authenticated" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete questions" ON "BTPTutorQuestion" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.has_permission('access:btp'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can update questions" ON "BTPTutorQuestion" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('access:btp'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('access:btp'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs with permission can read questions" ON "BTPTutorQuestion" AS PERMISSIVE FOR SELECT TO "authenticated" USING (( SELECT private.has_permission('access:btp'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Anyone can submit question" ON "BTPTutorQuestion" AS PERMISSIVE FOR INSERT TO "anon", "authenticated" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete categories" ON "Category" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can insert categories" ON "Category" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can update categories" ON "Category" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "Anyone can read categories" ON "Category" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete press releases" ON "CommuniqueDePresse" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can insert press releases" ON "CommuniqueDePresse" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can update press releases" ON "CommuniqueDePresse" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "Anyone can read press releases" ON "CommuniqueDePresse" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "ADMINs can delete events" ON "Event" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can insert events" ON "Event" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can update events" ON "Event" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "Anyone can read visible events" ON "Event" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (((visibility = true) OR ( SELECT private.is_admin() AS is_admin)));--> statement-breakpoint
CREATE POLICY "ADMINs can delete members" ON "Member" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can insert members" ON "Member" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can update members" ON "Member" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "Anyone can read members" ON "Member" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "ADMINs can read permissions" ON "Permission" AS PERMISSIVE FOR SELECT TO "authenticated" USING (( SELECT private.is_admin() AS is_admin));--> statement-breakpoint
CREATE POLICY "ADMINs can update users" ON "User" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('edit:user'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('edit:user'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Users can read own profile" ON "User" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((id = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_permission('access:users'::text) AS has_permission)));--> statement-breakpoint
CREATE POLICY "ADMINs can delete permissions" ON "UserPermission" AS PERMISSIVE FOR DELETE TO "authenticated" USING (( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can insert permissions" ON "UserPermission" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "ADMINs can update permissions" ON "UserPermission" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission)) WITH CHECK (( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission));--> statement-breakpoint
CREATE POLICY "Users can read own permissions" ON "UserPermission" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((("userId" = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.has_permission('edit:user-permissions'::text) AS has_permission)));
*/