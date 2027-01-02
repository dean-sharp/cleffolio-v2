CREATE TABLE "difficulty_levels" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"sort_order" bigint NOT NULL,
	"retired_at" text,
	CONSTRAINT "difficulty_levels_name_key_unique" UNIQUE("name_key")
);
--> statement-breakpoint
CREATE TABLE "edition_instruments" (
	"edition_id" text NOT NULL,
	"instrument_id" text NOT NULL,
	CONSTRAINT "edition_instruments_edition_id_instrument_id_pk" PRIMARY KEY("edition_id","instrument_id")
);
--> statement-breakpoint
CREATE TABLE "editions" (
	"id" text PRIMARY KEY NOT NULL,
	"piece_id" text NOT NULL,
	"position" bigint NOT NULL,
	"name" text NOT NULL,
	"format" text NOT NULL,
	"kind" text NOT NULL,
	"arranger" text,
	"arranger_folded" text,
	"key" text,
	"time_top" bigint,
	"time_bottom" bigint,
	"difficulty_level_id" text
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" text PRIMARY KEY NOT NULL,
	"edition_id" text NOT NULL,
	"page_number" bigint NOT NULL,
	"path" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" bigint NOT NULL,
	"hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"retired_at" text,
	CONSTRAINT "instruments_name_key_unique" UNIQUE("name_key")
);
--> statement-breakpoint
CREATE TABLE "pieces" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"title_folded" text COLLATE "C" NOT NULL,
	"description" text,
	"description_folded" text,
	"composer" text,
	"composer_folded" text,
	"composer_sort" text COLLATE "C",
	"style" text,
	"style_folded" text,
	"source" text,
	"source_folded" text,
	"primary_edition_id" text,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "uploads" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"file_name" text NOT NULL,
	"path" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" bigint NOT NULL,
	"hash" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "edition_instruments" ADD CONSTRAINT "edition_instruments_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_instruments" ADD CONSTRAINT "edition_instruments_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editions" ADD CONSTRAINT "editions_piece_id_pieces_id_fk" FOREIGN KEY ("piece_id") REFERENCES "public"."pieces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editions" ADD CONSTRAINT "editions_difficulty_level_id_difficulty_levels_id_fk" FOREIGN KEY ("difficulty_level_id") REFERENCES "public"."difficulty_levels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces" ADD CONSTRAINT "pieces_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces" ADD CONSTRAINT "pieces_primary_edition_id_editions_id_fk" FOREIGN KEY ("primary_edition_id") REFERENCES "public"."editions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "editions_piece_id_index" ON "editions" USING btree ("piece_id");--> statement-breakpoint
CREATE INDEX "files_edition_id_index" ON "files" USING btree ("edition_id");--> statement-breakpoint
CREATE INDEX "pieces_owner_id_index" ON "pieces" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "pieces_primary_edition_id_index" ON "pieces" USING btree ("primary_edition_id");--> statement-breakpoint
CREATE INDEX "uploads_user_id_index" ON "uploads" USING btree ("user_id");--> statement-breakpoint
-- Written by hand. Here, and not when the app starts, so that one an admin deletes stays deleted.
INSERT INTO "instruments" ("id", "name", "name_key") VALUES
('e8e24f33-c2d6-4063-a3f1-6fb22459aa12', 'Piano', 'piano'),
('8b5d6794-58dc-4b1f-9380-e26cf3bee155', 'Keyboard', 'keyboard'),
('56ca3dce-54e3-4fda-ba55-644a22ca1720', 'Organ', 'organ'),
('80a613d1-cd77-471a-9cfd-0f3364f7e4d6', 'Guitar', 'guitar'),
('7bf0ce3d-7928-4fdb-bc2a-cedd1665d0e5', 'Bass guitar', 'bass guitar'),
('da002044-de85-4dab-95dd-d33c27314821', 'Ukulele', 'ukulele'),
('90f5e66a-992a-4829-b24c-cb6e1803aee1', 'Voice', 'voice'),
('42d1baa7-4bc4-4383-aaf8-2c3779dcb05d', 'Violin', 'violin'),
('f225f189-214e-4879-9529-a739b7e1d25d', 'Viola', 'viola'),
('a86615a9-8bf9-4d0b-a07b-7d87f5dc3935', 'Cello', 'cello'),
('1f736291-abed-4b44-8a09-931b0147bee4', 'Double bass', 'double bass'),
('ee6bde8a-c21b-488f-949b-b4ff37eaa5ae', 'Harp', 'harp'),
('9433a29b-e5bf-4067-920c-ccec028d96a5', 'Flute', 'flute'),
('e9ffac53-118d-4d1c-a272-7745c1409b54', 'Piccolo', 'piccolo'),
('4490bedd-5531-4881-a6b1-22537d6c3f90', 'Oboe', 'oboe'),
('34540ce2-9eb5-4b36-b976-8ae17149afe8', 'Cor anglais', 'cor anglais'),
('1abdf96e-b3c1-4c35-84aa-caeaad9c8c37', 'Clarinet', 'clarinet'),
('256c5383-0a8b-437c-b1b9-b7dfcf4043d9', 'Bassoon', 'bassoon'),
('7bc9232f-71c6-4f4c-9591-dfb872843808', 'Saxophone', 'saxophone'),
('faa2f55f-dcfe-45d1-a431-3f96443d7af2', 'Recorder', 'recorder'),
('cee819e8-fd9c-4c4b-88b2-23fb2e777566', 'French horn', 'french horn'),
('b1998925-4b67-483e-8db2-7e25e5852b54', 'Trumpet', 'trumpet'),
('00564d15-1f8d-4186-821c-6681d5e001cd', 'Trombone', 'trombone'),
('9f99839b-448c-40b0-add2-3006115a0f17', 'Euphonium', 'euphonium'),
('a2164077-2f26-4b83-8cde-f05872107a4c', 'Tuba', 'tuba'),
('f566af5e-0e0b-49b2-b09b-e29dd775b235', 'Timpani', 'timpani'),
('32ee9c60-e015-44d6-aac7-130d02b73cc9', 'Percussion', 'percussion'),
('724859ec-f6b9-4361-9edd-99e76e9c5a72', 'Drum kit', 'drum kit');--> statement-breakpoint
INSERT INTO "difficulty_levels" ("id", "name", "name_key", "sort_order") VALUES
('9ad7d320-df21-4361-bcf8-d9ebdec286e6', 'Initial', 'initial', 1),
('d1203791-b3f8-41a5-bb50-ff1b1e577066', 'Grade 1', 'grade 1', 2),
('d856e9ad-c9e5-4a59-8679-3b0fb489d11f', 'Grade 2', 'grade 2', 3),
('50f80127-ef2d-4922-baa9-8f1e3eea3b9c', 'Grade 3', 'grade 3', 4),
('1a2b731f-1273-48ec-84a2-b46d4c148365', 'Grade 4', 'grade 4', 5),
('67855041-6f6b-427b-9bb4-3b19f1804632', 'Grade 5', 'grade 5', 6),
('9f783f47-5c19-4abd-b1d2-4e000bf9720d', 'Grade 6', 'grade 6', 7),
('d73ec543-d940-42bc-90d4-f214a27aff25', 'Grade 7', 'grade 7', 8),
('50fba3f9-edff-4cc7-b531-84a2d7e6acc4', 'Grade 8', 'grade 8', 9);
