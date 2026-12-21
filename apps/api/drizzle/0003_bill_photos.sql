CREATE TABLE "expense_photo_data" (
	"photo_id" uuid PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expense_id" uuid NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expense_photo_data" ADD CONSTRAINT "expense_photo_data_photo_id_expense_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."expense_photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_photos_group_seq_idx" ON "expense_photos" USING btree ("group_id","seq");--> statement-breakpoint
CREATE INDEX "expense_photos_expense_idx" ON "expense_photos" USING btree ("expense_id");--> statement-breakpoint
-- Photos are already compressed (WebP/JPEG): store them as-is instead of trying to compress again.
ALTER TABLE "expense_photo_data" ALTER COLUMN "data" SET STORAGE EXTERNAL;