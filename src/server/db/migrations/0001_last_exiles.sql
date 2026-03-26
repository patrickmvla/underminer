ALTER TABLE "memes" ADD COLUMN "slug" text NOT NULL;--> statement-breakpoint
ALTER TABLE "memes" ADD CONSTRAINT "memes_slug_unique" UNIQUE("slug");