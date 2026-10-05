CREATE TABLE "player_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_id" uuid NOT NULL,
	"fftt_id" varchar(32),
	"played_on" date NOT NULL,
	"opponent_name" varchar(96) NOT NULL,
	"opponent_license_number" varchar(16),
	"opponent_points" real,
	"won" boolean NOT NULL,
	"forfeit" boolean DEFAULT false NOT NULL,
	"coefficient" real DEFAULT 1 NOT NULL,
	"event_label" varchar(128),
	"validated" boolean NOT NULL,
	"points_result" real,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);

ALTER TABLE "players" ADD COLUMN "license_number" varchar(16);
ALTER TABLE "players" ADD COLUMN "monthly_points" real;
ALTER TABLE "players" ADD COLUMN "initial_points" real;
ALTER TABLE "players" ADD COLUMN "games_synced_at" timestamp;
ALTER TABLE "player_games" ADD CONSTRAINT "player_games_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "player_games_player_id_idx" ON "player_games" USING btree ("player_id");