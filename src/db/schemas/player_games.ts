import {
  boolean,
  date,
  index,
  pgTable,
  real,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'
import { timestamps } from './timestamps.js'
import { players } from './players.js'

/**
 * Individual games of a player as known to SPID, every competition included. A
 * game not validated yet has no points result: its value is computed to give
 * the virtual points of the player.
 */
export const player_games = pgTable(
  'player_games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    player_id: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    fftt_id: varchar('fftt_id', { length: 32 }),
    played_on: date('played_on').notNull(),
    opponent_name: varchar('opponent_name', { length: 96 }).notNull(),
    opponent_license_number: varchar('opponent_license_number', {
      length: 16,
    }),
    /** Points of the opponent when the game was played. */
    opponent_points: real('opponent_points'),
    won: boolean('won').notNull(),
    forfeit: boolean('forfeit').notNull().default(false),
    coefficient: real('coefficient').notNull().default(1),
    event_label: varchar('event_label', { length: 128 }),
    /** Whether the federation has validated the game and published its points. */
    validated: boolean('validated').notNull(),
    /** Points won or lost, as published once the game is validated. */
    points_result: real('points_result'),
    ...timestamps,
  },
  (table) => [index('player_games_player_id_idx').on(table.player_id)]
)

export type PlayerGame = typeof player_games.$inferSelect
export type PlayerGameInsert = typeof player_games.$inferInsert
