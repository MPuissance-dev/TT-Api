import {
  integer,
  pgTable,
  real,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'
import { timestamps } from './timestamps.js'
import { clubs } from './clubs.js'

export const players = pgTable(
  'players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    firstName: varchar('firstName', { length: 32 }).notNull(),
    lastName: varchar('lastName', { length: 32 }).notNull(),
    ffttId: varchar('fftt_id', { length: 32 }),
    licenseNumber: varchar('license_number', { length: 16 }),
    points: integer('points').notNull(),
    /** Official points of the latest monthly ranking. */
    monthlyPoints: real('monthly_points'),
    /** Points the season started with, as published by the FFTT. */
    initialPoints: real('initial_points'),
    /** Last time the individual games of the player were downloaded. */
    gamesSyncedAt: timestamp('games_synced_at'),
    clubId: uuid('club_id')
      .references(() => clubs.id)
      .notNull(),
    ...timestamps,
  },
  (table) => [unique('players_fftt_id_unique').on(table.ffttId)]
)

export type Player = typeof players.$inferSelect
