import type { PosterEncounter } from './view-model.js'

interface ClubResult {
  readonly clubTeam: PosterEncounter['homeTeam']
  readonly opponent: PosterEncounter['awayTeam']
  readonly clubScore: number
  readonly opponentScore: number
}

const clubResult = (
  encounter: PosterEncounter,
  clubNumber: string
): ClubResult | undefined => {
  if (
    encounter.status !== 'PLAYED' ||
    encounter.homeScore === null ||
    encounter.awayScore === null
  ) {
    return undefined
  }

  if (encounter.homeTeam.clubNumber === clubNumber) {
    return {
      clubTeam: encounter.homeTeam,
      opponent: encounter.awayTeam,
      clubScore: encounter.homeScore,
      opponentScore: encounter.awayScore,
    }
  }
  if (encounter.awayTeam.clubNumber === clubNumber) {
    return {
      clubTeam: encounter.awayTeam,
      opponent: encounter.homeTeam,
      clubScore: encounter.awayScore,
      opponentScore: encounter.homeScore,
    }
  }
  return undefined
}

const plural = (count: number, singular: string, pluralForm = `${singular}s`) =>
  `${count} ${count === 1 ? singular : pluralForm}`

const score = (result: ClubResult) =>
  `${result.clubScore}–${result.opponentScore}`

export const generateEncountersCaption = (
  encounters: PosterEncounter[],
  clubNumber: string
): string => {
  const clubEncounters = encounters.filter(
    (encounter) =>
      encounter.homeTeam.clubNumber === clubNumber ||
      encounter.awayTeam.clubNumber === clubNumber
  )
  const dayNumber = clubEncounters[0]?.championshipDayNumber
  const heading = `🏓 Week-end de championnat${dayNumber === null || dayNumber === undefined ? '' : ` · journée ${String(dayNumber)}`} !`

  if (clubEncounters.length === 0) {
    return `${heading}\nPas de rencontre du club à signaler cette fois-ci. On se retrouve bientôt autour de la table ! 💪`
  }

  const played = clubEncounters
    .map((encounter) => clubResult(encounter, clubNumber))
    .filter((result): result is ClubResult => result !== undefined)

  if (played.length === 0) {
    return `${heading}\n⏳ Les rencontres n'ont pas encore livré leurs résultats. On a hâte de vous retrouver à la table !`
  }

  const wins = played.filter(
    (result) => result.clubScore > result.opponentScore
  )
  const losses = played.filter(
    (result) => result.clubScore < result.opponentScore
  )
  const draws = played.filter(
    (result) => result.clubScore === result.opponentScore
  )
  const pending = clubEncounters.length - played.length
  const lines = [heading, '']
  const balance = [
    wins.length === 0 ? undefined : plural(wins.length, 'victoire'),
    losses.length === 0 ? undefined : plural(losses.length, 'défaite'),
    draws.length === 0
      ? undefined
      : plural(draws.length, 'match nul', 'matchs nuls'),
  ].filter((part): part is string => part !== undefined)

  lines.push(`Bilan : ${balance.join(', ')}.`, '')

  for (const result of wins) {
    lines.push(
      `✅ ${result.clubTeam.name} s'impose ${score(result)} face à ${result.opponent.name} !`
    )
  }
  for (const result of losses) {
    lines.push(
      `😤 ${result.clubTeam.name} s'incline ${score(result)} contre ${result.opponent.name}.`
    )
  }
  for (const result of draws) {
    lines.push(
      `🤝 ${result.clubTeam.name} partage les points avec ${result.opponent.name} (${score(result)}).`
    )
  }

  if (wins.length > 0 && losses.length > 0) {
    lines.push(
      '',
      'Bravo pour les victoires, et on ne lâche rien : la prochaine sera la bonne 💪'
    )
  } else if (losses.length > 0) {
    lines.push('', 'On garde la tête haute, la prochaine sera la bonne 💪')
  } else if (wins.length > 0) {
    lines.push(
      '',
      'Un grand bravo à toutes les équipes, on continue comme ça ! 🔥'
    )
  }

  const closestWin = wins
    .filter((result) => result.clubScore - result.opponentScore <= 2)
    .sort(
      (a, b) => a.clubScore - a.opponentScore - (b.clubScore - b.opponentScore)
    )[0]
  if (closestWin !== undefined) {
    lines.push(
      '',
      `🔥 Mention spéciale à ${closestWin.clubTeam.name} pour cette victoire au finish (${score(closestWin)}) !`
    )
  }

  if (pending > 0) {
    lines.push(
      '',
      `⏳ ${plural(pending, 'résultat', 'résultats')} encore attendu${pending === 1 ? '' : 's'}.`
    )
  }

  return lines.join('\n')
}
