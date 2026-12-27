CREATE TABLE "study_feasibilities" (
	"study_id" uuid PRIMARY KEY NOT NULL,
	"parcels_key" text NOT NULL,
	"inputs" jsonb NOT NULL,
	"saved_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_feasibilities" ADD CONSTRAINT "study_feasibilities_study_id_studies_id_fk" FOREIGN KEY ("study_id") REFERENCES "public"."studies"("id") ON DELETE cascade ON UPDATE no action;