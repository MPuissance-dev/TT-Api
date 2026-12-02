CREATE TABLE "criterium_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"tour" smallint NOT NULL,
	"played_on" date,
	"division_fftt_id" varchar(16) NOT NULL,
	"division_label" varchar(128) NOT NULL,
	"rank" integer NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "criterium_results_season_id_player_id_tour_unique" UNIQUE("season_id","player_id","tour")
);

ALTER TABLE "criterium_results" ADD CONSTRAINT "criterium_results_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "criterium_results" ADD CONSTRAINT "criterium_results_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;