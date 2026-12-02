import {
  date,
  integer,
  pgTable,
  smallint,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'
import { timestamps } from './timestamps.js'
import { players } from './players.js'
import { seasons } from './seasons.js'

/** Échelon and final place of a club player at a tour of the Critérium fédéral. */
export const criterium_results = pgTable(
  'criterium_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    season_id: uuid('season_id')
      .references(() => seasons.id, { onDelete: 'cascade' })
      .notNull(),
    player_id: uuid('player_id')
      .references(() => players.id, { onDelete: 'cascade' })
      .notNull(),
    tour: smallint('tour').notNull(),
    played_on: date('played_on'),
    division_fftt_id: varchar('division_fftt_id', { length: 16 }).notNull(),
    /** Division label as the federation gives it, such as `D44_D1 CADETS (M)`. */
    division_label: varchar('division_label', { length: 128 }).notNull(),
    rank: integer('rank').notNull(),
    ...timestamps,
  },
  (table) => [unique().on(table.season_id, table.player_id, table.tour)]
)

export type CriteriumResult = typeof criterium_results.$inferSelect
export type CriteriumResultInsert = typeof criterium_results.$inferInsert
