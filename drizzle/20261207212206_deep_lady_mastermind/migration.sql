ALTER TABLE "Remboursement" ADD COLUMN "numeroFDR" text NOT NULL;--> statement-breakpoint
ALTER TABLE "Remboursement" ADD COLUMN "adresse" text NOT NULL;--> statement-breakpoint
ALTER TABLE "Remboursement" ADD COLUMN "ville" text NOT NULL;--> statement-breakpoint
ALTER TABLE "Remboursement" ADD COLUMN "codePostal" text NOT NULL;--> statement-breakpoint
ALTER TABLE "Remboursement" ADD COLUMN "virementOrdre" text NOT NULL;--> statement-breakpoint
ALTER TABLE "Remboursement" ADD COLUMN "depenses" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "Remboursement" DROP COLUMN "dateVoyage";--> statement-breakpoint
ALTER TABLE "Remboursement" DROP COLUMN "depart";--> statement-breakpoint
ALTER TABLE "Remboursement" DROP COLUMN "arrivee";--> statement-breakpoint
ALTER TABLE "Remboursement" DROP COLUMN "objet";--> statement-breakpoint
ALTER TABLE "Remboursement" DROP COLUMN "montantTTC";--> statement-breakpoint
CREATE UNIQUE INDEX "Remboursement_numeroFDR_key" ON "Remboursement" ("numeroFDR");