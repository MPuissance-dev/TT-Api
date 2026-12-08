// @ts-check

const app = document.querySelector('#app')

const categoryLabels = {
  senior: 'Adultes',
  youth: 'Jeunes',
  veteran: 'Vétérans',
  leisure: 'Loisirs',
}
const statusLabels = {
  PLAYED: 'Jouée',
  SCHEDULED: 'À venir',
  REPORTED: 'Reportée',
}

/** Same rule as the API: a season starts in July, and so does its first phase. */
const today = new Date()
const currentSeason = () => {
  const start =
    today.getMonth() + 1 >= 7 ? today.getFullYear() : today.getFullYear() - 1
  return `${start}/${start + 1}`
}
const currentPhase = () => (today.getMonth() + 1 >= 7 ? 1 : 2)

const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ]
  )

const query = (params) =>
  new URLSearchParams(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null
    )
  ).toString()

const api = async (url, options) => {
  const response = await fetch(url, {
    ...options,
    headers: options?.body ? { 'content-type': 'application/json' } : undefined,
  })
  if (response.status === 404) {
    throw new Error('Élément introuvable.')
  }
  if (!response.ok) {
    throw new Error(`L'API a répondu ${response.status}.`)
  }
  return response.json()
}

/* Dates are Paris wall-clock times stored on the UTC calendar, midnight meaning no time is known. */
const formatDate = (iso, withTime = true) => {
  const date = new Date(iso)
  const day = date.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const hours = date.getUTCHours()
  const minutes = date.getUTCMinutes()
  if (!withTime || (hours === 0 && minutes === 0)) {
    return day
  }
  return `${day} à ${hours}h${String(minutes).padStart(2, '0')}`
}

const formatWeekend = ({ start, end }) => {
  const format = (iso, options) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', {
      ...options,
      timeZone: 'UTC',
    })
  return `${format(start, { day: 'numeric' })} – ${format(end, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })}`
}

const score = (home, away) =>
  home === null || home === undefined || away === null || away === undefined
    ? '–'
    : `${home} – ${away}`

/** Name of the followed club, loaded once by the router; null keeps every team linked. */
let clubName = /** @type {string | null} */ (null)
/** @type {Promise<void> | undefined} */
let clubLoading
const loadClubName = () =>
  (clubLoading ??= api('/api/teams')
    .then((club) => {
      clubName = club.clubName
    })
    .catch(() => {
      clubLoading = undefined
    }))

/* Only the club's own teams have a page worth opening. */
const teamLink = (team, context) =>
  clubName !== null && team.clubName !== clubName
    ? `<span>${escape(team.name)}</span>`
    : `<a href="#/team/${escape(team.id)}?${query(context)}">${escape(team.name)}</a>`
const playerLink = (player, context) =>
  `<a href="#/player/${escape(player.id)}?${query({
    season: context.season,
    phase: context.phase,
  })}">${escape(player.fullName)}</a>`
const encounterLink = (encounter, context, label) =>
  `<a href="#/encounter/${escape(encounter.id)}?${query({
    category: context.category,
  })}">${label}</a>`
const players = (list, context) =>
  list.length === 0
    ? '<span class="muted">—</span>'
    : list.map((player) => playerLink(player, context)).join(' / ')

/* The CSP forbids javascript: URLs: a click handler goes back, or home when the page was opened directly. */
const backLink = '<a href="#/" class="back" data-back>← Retour</a>'
// Each history entry remembers how deep it sits in the app, so Retour never leaves it.
const pageDepth = () => history.state?.depth ?? 0
history.replaceState({ depth: pageDepth() }, '')
let lastDepth = pageDepth()
window.addEventListener('hashchange', () => {
  if (history.state?.depth === undefined) {
    history.replaceState({ depth: lastDepth + 1 }, '')
  }
  lastDepth = pageDepth()
})
document.addEventListener('click', (event) => {
  const link = /** @type {HTMLElement} */ (event.target).closest?.(
    '[data-back]'
  )
  if (link && pageDepth() > 0) {
    event.preventDefault()
    history.back()
  }
})

/* ---------- Pages ---------- */

const championships = [
  { category: 'senior', icon: '🏓', description: 'Championnat seniors' },
  { category: 'youth', icon: '🧒', description: 'Championnat jeunes' },
  { category: 'veteran', icon: '🎖️', description: 'Championnat vétérans' },
  { category: 'leisure', icon: '🤝', description: 'Championnat loisirs' },
]

const criteriumTourCount = 4

const championshipSummary = (encounters) => {
  if (encounters.length === 0) {
    return 'Aucune rencontre'
  }
  const played = encounters.filter(({ status }) => status === 'PLAYED').length
  /* Stored dates are Paris wall-clock times on the UTC calendar: compare days only. */
  const todayIso = new Date(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  ).toISOString()
  const next = encounters
    .filter(
      ({ status, played_at }) => status !== 'PLAYED' && played_at >= todayIso
    )
    .map(({ played_at }) => played_at)
    .sort()[0]
  return [
    `${encounters.length} rencontre${encounters.length > 1 ? 's' : ''}`,
    `${played} jouée${played > 1 ? 's' : ''}`,
    ...(next === undefined ? [] : [`prochaine : ${formatDate(next)}`]),
  ].join(' · ')
}

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`

/* FFTT division names often already end with the pool, "D44 D1 SENIORS Poule 2". */
const divisionLabel = ({ division, pool }) =>
  division.toLowerCase().endsWith(pool.toLowerCase())
    ? division
    : `${division} · ${pool}`

const clubTeamCard = (entry, context) => {
  const standing =
    entry.rank === null
      ? '<span class="muted">Pas encore classée</span>'
      : `<span class="team-rank">${entry.rank}<sup>${entry.rank === 1 ? 'er' : 'e'}</sup></span>
         <span class="muted">${plural(entry.points ?? 0, 'pt')} · ${entry.wins ?? 0} V · ${entry.draws ?? 0} N · ${entry.losses ?? 0} D</span>`
  return `
    <a class="team-card card" href="#/team/${escape(entry.team.id)}?${query({ ...context, category: entry.category })}">
      <strong>${escape(entry.team.name)}</strong>
      <span class="muted">${escape(divisionLabel(entry))}</span>
      <span class="team-standing">${standing}</span>
    </a>`
}

const renderClubTeams = (teams, context) => {
  if (teams.length === 0) {
    return '<p class="muted">Aucune équipe engagée sur cette phase.</p>'
  }
  return championships
    .map(({ category, icon }) => {
      const list = teams.filter((entry) => entry.category === category)
      return list.length === 0
        ? ''
        : `<section class="club-teams-category">
            <h3><span aria-hidden="true">${icon}</span> ${escape(categoryLabels[category])}
              <span class="muted">${plural(list.length, 'équipe')}</span></h3>
            <div class="team-cards">${list.map((entry) => clubTeamCard(entry, context)).join('')}</div>
          </section>`
    })
    .join('')
}

const renderHome = (params) => {
  const context = {
    season: params.get('season') ?? currentSeason(),
    phase: Number(params.get('phase') ?? currentPhase()),
  }

  app.innerHTML = `
    <h1>Championnats du club</h1>
    <form class="home-filters">
      <label>Saison
        <input type="text" name="season" value="${escape(context.season)}" pattern="\\d{4}/\\d{4}" required />
      </label>
      <label>Phase
        <select name="phase">
          ${[1, 2]
            .map(
              (phase) =>
                `<option value="${phase}" ${phase === context.phase ? 'selected' : ''}>Phase ${phase}</option>`
            )
            .join('')}
        </select>
      </label>
    </form>
    <nav class="championships">
      ${championships
        .map(
          ({ category, icon, description }) => `
            <a class="championship card" data-category="${category}"
               href="#/calendar?${query({ ...context, category })}">
              <span class="icon" aria-hidden="true">${icon}</span>
              <strong>${escape(categoryLabels[category])}</strong>
              <span class="muted">${escape(description)}</span>
              <span class="summary muted">Chargement…</span>
            </a>`
        )
        .join('')}
    </nav>
    <h2>Équipes du club</h2>
    <div class="club-teams"><p class="muted">Chargement…</p></div>
    <h2>Compétitions individuelles</h2>
    <nav class="championships">
      <a class="championship card" data-criterium
         href="#/criterium?${query({ season: context.season })}">
        <span class="icon" aria-hidden="true">🏆</span>
        <strong>Critérium fédéral</strong>
        <span class="muted">${criteriumTourCount} tours · coefficient 1,5</span>
        <span class="summary muted">Chargement…</span>
      </a>
    </nav>`

  const form = /** @type {HTMLFormElement} */ (app.querySelector('form'))
  form.addEventListener('change', () => {
    if (form.reportValidity()) {
      location.hash = `#/?${query(Object.fromEntries(new FormData(form)))}`
    }
  })
  form.addEventListener('submit', (event) => event.preventDefault())

  /* Tiles render at once; each one fills its summary when its own request answers. */
  for (const { category } of championships) {
    const tile = app.querySelector(`[data-category="${category}"]`)
    const summary = tile?.querySelector('.summary')
    api('/api/encounters/encounters-search', {
      method: 'POST',
      body: JSON.stringify({ ...context, category }),
    })
      .then((encounters) => {
        if (summary) summary.textContent = championshipSummary(encounters)
        tile?.classList.toggle('empty', encounters.length === 0)
      })
      .catch(() => {
        if (summary) summary.textContent = 'Indisponible'
      })
  }

  const clubTeams = app.querySelector('.club-teams')
  api(`/api/teams?${query(context)}`)
    .then(({ teams }) => {
      if (clubTeams) clubTeams.innerHTML = renderClubTeams(teams, context)
    })
    .catch(() => {
      if (clubTeams)
        clubTeams.innerHTML = '<p class="muted">Équipes indisponibles</p>'
    })

  const criteriumTile = app.querySelector('[data-criterium]')
  const criteriumSummary = criteriumTile?.querySelector('.summary')
  api(`/api/players/criterium?${query({ season: context.season })}`)
    .then(({ tours }) => {
      const played = tours.filter(({ players }) => players.length > 0)
      const entrants = new Set(
        played.flatMap(({ players }) => players.map(({ player }) => player.id))
      )
      if (criteriumSummary) {
        criteriumSummary.textContent =
          played.length === 0
            ? 'Aucun tour joué'
            : `${played.length}/${Math.max(criteriumTourCount, tours.length)} tours joués · ${entrants.size} joueur${entrants.size > 1 ? 's' : ''}`
      }
      criteriumTile?.classList.toggle('empty', played.length === 0)
    })
    .catch(() => {
      if (criteriumSummary) criteriumSummary.textContent = 'Indisponible'
    })
}

const renderCalendar = async (params) => {
  const context = {
    season: params.get('season') ?? currentSeason(),
    phase: Number(params.get('phase') ?? currentPhase()),
    category: params.get('category') ?? 'senior',
  }

  const [calendar, encounters] = await Promise.all([
    api(`/api/encounters/calendar?${query(context)}`),
    api('/api/encounters/encounters-search', {
      method: 'POST',
      body: JSON.stringify(context),
    }),
  ])

  const byDay = new Map()
  for (const encounter of encounters) {
    const day = encounter.championshipDayNumber
    byDay.set(day, [...(byDay.get(day) ?? []), encounter])
  }

  /* The API already orders encounters from the highest division down. */
  const renderEncounters = (list) => {
    const byDivision = new Map()
    for (const encounter of list) {
      const key = `${encounter.division} · ${encounter.pool}`
      byDivision.set(key, [...(byDivision.get(key) ?? []), encounter])
    }

    return [...byDivision.entries()]
      .map(
        ([division, divisionEncounters]) => `
          <div class="division">${escape(division)}</div>
          ${divisionEncounters
            .map(
              (encounter) => `
                <div class="encounter">
                  <div>${teamLink(encounter.homeTeam, context)}</div>
                  <div class="score">${encounterLink(
                    encounter,
                    context,
                    escape(score(encounter.homeScore, encounter.awayScore))
                  )}</div>
                  <div class="away">${teamLink(encounter.awayTeam, context)}</div>
                </div>`
            )
            .join('')}`
      )
      .join('')
  }

  const back = `<a href="#/?${query({ season: context.season, phase: context.phase })}" class="back">← Championnats</a>`
  const title = `${escape(categoryLabels[context.category])} · Phase ${context.phase}`
  const withoutDay = byDay.get(null) ?? []
  const selected = params.get('day')

  if (selected === null) {
    const tile = (day, label, dates, list) => {
      const played = list.filter(({ status }) => status === 'PLAYED').length
      return `
        <a class="championship card ${list.length === 0 ? 'empty' : ''}"
           href="#/calendar?${query({ ...context, day })}">
          <strong>${label}</strong>
          ${dates === null ? '' : `<span class="muted">${escape(dates)}</span>`}
          <span class="summary muted">${
            list.length === 0
              ? 'Aucune rencontre'
              : `${list.length} rencontre${list.length > 1 ? 's' : ''} · ${
                  played === list.length
                    ? `${played > 1 ? 'toutes jouées' : 'jouée'}`
                    : played === 0
                      ? 'à venir'
                      : `${played} jouée${played > 1 ? 's' : ''}`
                }`
          }</span>
        </a>`
    }
    const tiles = [
      ...calendar.days.map((day) =>
        tile(
          day.dayNumber,
          `Journée ${day.dayNumber}`,
          formatWeekend(day.weekend),
          byDay.get(day.dayNumber) ?? []
        )
      ),
      ...(withoutDay.length === 0
        ? []
        : [tile('other', 'Autres rencontres', null, withoutDay)]),
    ]
    app.innerHTML = `
      ${back}
      <h1>${title}
        <a class="day-action" href="#/poster?${query({ ...context, kind: 'team-standings' })}">Point classements</a></h1>
      <p class="muted">Saison ${escape(context.season)}</p>
      ${
        tiles.length === 0
          ? '<p class="card muted">Aucune rencontre pour ce calendrier.</p>'
          : `<nav class="championships">${tiles.join('')}</nav>`
      }`
    return
  }

  const menu = `<a href="#/calendar?${query(context)}" class="back">← Journées</a>`
  if (selected === 'other') {
    app.innerHTML = `
      ${menu}
      <h1>${title} · Autres rencontres</h1>
      <section class="card">${renderEncounters(withoutDay)}</section>`
    return
  }

  const day = calendar.days.find(
    ({ dayNumber }) => String(dayNumber) === selected
  )
  if (day === undefined) {
    throw new Error('Élément introuvable.')
  }
  const list = byDay.get(day.dayNumber) ?? []
  app.innerHTML = `
    ${menu}
    <h1>${title} · Journée ${day.dayNumber}</h1>
    <p class="muted">${escape(formatWeekend(day.weekend))}
      <a class="day-action" href="#/poster?${query({ ...context, dayNumber: day.dayNumber, kind: 'top-performances' })}">Top perfs</a>
      <a class="day-action" href="#/poster?${query({ ...context, dayNumber: day.dayNumber, kind: 'day-insights' })}">Faits insolites</a>
      <a class="day-action" href="#/poster?${query({ ...context, dayNumber: day.dayNumber })}">Affiche</a></p>
    <section class="card">${
      list.length === 0
        ? '<p class="muted">Aucune rencontre ce week-end.</p>'
        : renderEncounters(list)
    }</section>`
}

const renderEncounter = async (id, params) => {
  const encounter = await api(`/api/encounters/${encodeURIComponent(id)}`)
  const context = {
    season: encounter.season,
    phase: encounter.phase,
    category: params.get('category') ?? 'senior',
  }

  const lineup = (team) =>
    team.lineup.length === 0
      ? '<p class="muted">Composition non publiée.</p>'
      : `<ul>${team.lineup
          .map(
            (player) =>
              `<li>${playerLink(player, context)} <span class="muted">${escape(
                player.points
              )} pts</span></li>`
          )
          .join('')}</ul>`

  const winnerClass = (match, side) => (match.winner === side ? 'won' : '')

  app.innerHTML = `
    ${backLink}
    <p class="muted">${escape(encounter.division)} · ${escape(encounter.pool)}
      ${encounter.championshipDayNumber ? ` · Journée ${encounter.championshipDayNumber}` : ''}
      · ${escape(formatDate(encounter.played_at))}
      <span class="badge">${escape(statusLabels[encounter.status])}</span>
      <button type="button" class="sync secondary" data-encounter-sync>
        <span class="spinner" aria-hidden="true"></span>
        <span data-label>Resynchroniser cette rencontre</span>
      </button></p>
    <div class="card encounter">
      <h1>${teamLink(encounter.homeTeam, context)}</h1>
      <div class="score" style="font-size:1.6rem">${escape(
        score(encounter.homeScore, encounter.awayScore)
      )}</div>
      <h1 class="away">${teamLink(encounter.awayTeam, context)}</h1>
    </div>

    <h2>Compositions</h2>
    <div class="card encounter" style="align-items:start">
      <div>${lineup(encounter.homeTeam)}</div>
      <div></div>
      <div>${lineup(encounter.awayTeam)}</div>
    </div>

    <h2>Parties</h2>
    ${
      encounter.matches.length === 0
        ? '<p class="card muted">Feuille de match non publiée.</p>'
        : `<table>
            <thead><tr><th>#</th><th>${escape(encounter.homeTeam.name)}</th>
              <th class="num">Score</th><th>${escape(encounter.awayTeam.name)}</th>
              <th>Manches</th></tr></thead>
            <tbody>${encounter.matches
              .map(
                (match) => `
                  <tr>
                    <td>${match.number}${match.type === 'DOUBLE' ? ' <span class="badge">Double</span>' : ''}</td>
                    <td class="${winnerClass(match, 'HOME')}">${players(match.homePlayers, context)}</td>
                    <td class="num">${escape(score(match.homeScore, match.awayScore))}</td>
                    <td class="${winnerClass(match, 'AWAY')}">${players(match.awayPlayers, context)}</td>
                    <td class="muted">${escape(match.setDetails ?? '')}</td>
                  </tr>`
              )
              .join('')}</tbody>
          </table>`
    }`

  const resync = app.querySelector('[data-encounter-sync]')
  resync.addEventListener('click', () =>
    runSynchronization({
      button: resync,
      url: `/api/fftt/encounters/${encodeURIComponent(id)}/synchronization`,
      body: {},
      pending: 'Resynchronisation de la rencontre en cours avec la FFTT…',
      success: (summary) =>
        `Rencontre resynchronisée : ${summary.matches} parties, ${summary.lineups} joueurs alignés.`,
    })
  )
}

const renderTeam = async (id, params) => {
  const context = {
    season: params.get('season') ?? currentSeason(),
    phase: Number(params.get('phase') ?? currentPhase()),
    category: params.get('category') ?? 'senior',
  }
  const team = await api(
    `/api/teams/${encodeURIComponent(id)}?${query(context)}`
  )
  const otherPhase = context.phase === 1 ? 2 : 1

  const own = team.ranking.find((entry) => entry.team.id === team.id)
  /* Usually the first team goes up and the last two go down; tiny pools keep everyone. */
  const zoneOf = (index) =>
    team.ranking.length < 4
      ? ''
      : index === 0
        ? 'promotion'
        : index >= team.ranking.length - 2
          ? 'relegation'
          : ''
  const zoneTitles = { promotion: 'Montée', relegation: 'Descente' }
  const resultOf = (encounter) => {
    if (encounter.status !== 'PLAYED') return ''
    const home = encounter.homeTeam.id === team.id
    const [mine, theirs] = home
      ? [encounter.homeScore, encounter.awayScore]
      : [encounter.awayScore, encounter.homeScore]
    if (mine === null || theirs === null) return ''
    const [label, kind] =
      mine > theirs
        ? ['V', 'won']
        : mine < theirs
          ? ['D', 'lost']
          : ['N', 'draw']
    return `<span class="result-chip ${kind}">${label}</span>`
  }

  app.innerHTML = `
    ${backLink}
    <section class="team-hero card">
      <div>
        <h1>${escape(team.name)}</h1>
        <p class="muted">${escape(team.clubName)} · ${escape(categoryLabels[team.category])}
          · Saison ${escape(team.season)} · Phase ${team.phase}
          (<a href="#/team/${escape(team.id)}?${query({ ...context, phase: otherPhase })}">voir la phase ${otherPhase}</a>)</p>
        ${
          team.division === null
            ? '<p class="muted">Équipe non engagée sur cette phase.</p>'
            : `<p><span class="badge">${escape(team.division.level)}</span>
                ${escape(divisionLabel({ division: team.division.name, pool: team.pool ?? '' }))}</p>`
        }
      </div>
      ${
        own === undefined || own.rank === null
          ? ''
          : `<div class="team-hero-stats">
              <div><span class="team-rank">${own.rank}<sup>${own.rank === 1 ? 'er' : 'e'}</sup></span>
                <span class="muted">sur ${team.ranking.length}</span></div>
              <div><strong>${escape(own.points ?? 0)}</strong><span class="muted">pts</span></div>
              <div><strong class="won">${escape(own.wins ?? 0)}</strong><span class="muted">V</span></div>
              <div><strong>${escape(own.draws ?? 0)}</strong><span class="muted">N</span></div>
              <div><strong class="lost">${escape(own.losses ?? 0)}</strong><span class="muted">D</span></div>
            </div>`
      }
    </section>

    <h2>Classement</h2>
    ${
      team.ranking.length === 0
        ? '<p class="card muted">Classement non disponible.</p>'
        : `<div class="table-card card"><table class="pool-ranking">
            <thead><tr><th class="num">#</th><th>Équipe</th><th class="num">Pts</th><th class="num">J</th>
              <th class="num">V</th><th class="num">N</th><th class="num">D</th>
              <th class="num">Parties</th></tr></thead>
            <tbody>${team.ranking
              .map((entry, index) => {
                const zone = zoneOf(index)
                return `
                  <tr class="${[zone, entry.team.id === team.id ? 'highlight' : ''].join(' ')}"
                      ${zone === '' ? '' : `title="${zoneTitles[zone]}"`}>
                    <td class="num"><span class="pool-rank">${escape(entry.rank ?? '')}</span></td>
                    <td>${teamLink(entry.team, context)}${
                      zone === ''
                        ? ''
                        : ` <span class="zone-tag ${zone}">${zone === 'promotion' ? '▲' : '▼'}</span>`
                    }</td>
                    <td class="num"><strong>${escape(entry.points ?? '')}</strong></td>
                    <td class="num">${escape(entry.played ?? '')}</td>
                    <td class="num">${escape(entry.wins ?? '')}</td>
                    <td class="num">${escape(entry.draws ?? '')}</td>
                    <td class="num">${escape(entry.losses ?? '')}</td>
                    <td class="num muted">${
                      entry.gamesWon === null
                        ? ''
                        : `${entry.gamesWon} – ${entry.gamesLost}`
                    }</td>
                  </tr>`
              })
              .join('')}</tbody>
          </table>
          ${
            team.ranking.length < 4
              ? ''
              : `<p class="zone-legend muted">
                  <span><span class="zone-swatch promotion"></span>Montée</span>
                  <span><span class="zone-swatch relegation"></span>Descente</span>
                  <span>Zones indicatives : en général le 1er monte et les 2 derniers descendent.</span>
                </p>`
          }</div>`
    }

    <h2>Calendrier</h2>
    ${
      team.calendar.length === 0
        ? '<p class="card muted">Aucune rencontre.</p>'
        : `<div class="table-card card"><table>
            <thead><tr><th>J.</th><th>Date</th><th>Rencontre</th><th class="num">Score</th><th></th></tr></thead>
            <tbody>${team.calendar
              .map(
                (encounter) => `
                  <tr>
                    <td>${escape(encounter.championshipDayNumber ?? '')}</td>
                    <td>${escape(formatDate(encounter.played_at))}</td>
                    <td>${teamLink(encounter.homeTeam, context)} – ${teamLink(encounter.awayTeam, context)}</td>
                    <td class="num">${encounterLink(
                      encounter,
                      context,
                      escape(
                        encounter.status === 'PLAYED'
                          ? score(encounter.homeScore, encounter.awayScore)
                          : statusLabels[encounter.status]
                      )
                    )}</td>
                    <td class="num">${resultOf(encounter)}</td>
                  </tr>`
              )
              .join('')}</tbody>
          </table></div>`
    }

    <h2>Joueurs</h2>
    ${
      team.players.length === 0
        ? '<p class="card muted">Aucun joueur aligné pour le moment.</p>'
        : `<div class="table-card card"><table class="team-players">
            <thead><tr><th>Joueur</th><th class="num">Classement</th><th class="num">Rencontres</th>
              <th class="num" title="Simples gagnés, un point chacun pour l'équipe">Points apportés</th>
              <th class="num" title="Simples perdus">Défaites</th><th>Victoires</th></tr></thead>
            <tbody>${team.players
              .map((player) => {
                const total = player.wins + player.losses
                const ratio =
                  total === 0 ? null : Math.round((player.wins / total) * 100)
                return `
                  <tr>
                    <td>${playerLink(player, context)}</td>
                    <td class="num muted">${escape(player.points)}</td>
                    <td class="num">${escape(player.appearances)}</td>
                    <td class="num"><strong class="won">${escape(player.wins)}</strong></td>
                    <td class="num"><span class="lost">${escape(player.losses)}</span></td>
                    <td>${
                      ratio === null
                        ? '<span class="muted">—</span>'
                        : `<span class="win-bar" title="${player.wins} V / ${player.losses} D"><span style="width:${ratio}%"></span></span>
                           <span class="muted">${ratio} %</span>`
                    }</td>
                  </tr>`
              })
              .join('')}</tbody>
          </table>
          <p class="zone-legend muted">Points apportés : simples gagnés dans les rencontres de l'équipe (doubles exclus).</p></div>`
    }`
}

/** Same rule as the API: the Critérium fédéral, whatever its prefix and accents. */
const isCriteriumEvent = (label) =>
  /criterium federal/i.test(
    String(label ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  )

/** `FED_Critérium Fédéral` reads `Critérium Fédéral`. */
const eventName = (label) => String(label ?? '').replace(/^[A-Z0-9]+_/, '')

const resultPill = (result, forfeit = false) =>
  forfeit
    ? '<span class="pill muted" title="Forfait">F</span>'
    : result === 'WON'
      ? '<span class="pill won" title="Victoire">V</span>'
      : result === 'LOST'
        ? '<span class="pill lost" title="Défaite">D</span>'
        : '<span class="pill muted" title="Non jouée">–</span>'

const renderPlayer = async (id, params) => {
  const context = {
    season: params.get('season') ?? currentSeason(),
    phase: Number(params.get('phase') ?? currentPhase()),
  }
  const [player, criterium] = await Promise.all([
    api(`/api/players/${encodeURIComponent(id)}?${query(context)}`),
    api(`/api/players/criterium?${query({ season: context.season })}`).catch(
      () => null
    ),
  ])
  const otherPhase = context.phase === 1 ? 2 : 1
  const teamCategories = new Map(
    player.encounters.map(({ team, category }) => [team.id, category])
  )
  const pointsDelta = (delta) =>
    delta === null
      ? '<span class="muted">—</span>'
      : `<span class="${delta > 0 ? 'won' : delta < 0 ? 'lost' : 'muted'}">${
          delta > 0 ? '+' : ''
        }${escape(delta.toLocaleString('fr-FR'))}</span>`
  const record = ({ won, lost }) =>
    `<span class="won">${won} V</span> <span class="lost">${lost} D</span>`

  // Every competition of the season when the FFTT games are known, else the phase sheets.
  const singles = player.seasonRecord ?? player.record.singles
  const singlesScope = player.seasonRecord
    ? 'toutes compétitions · saison'
    : 'championnat · phase'
  const { won, lost } = singles
  const winRate =
    won + lost === 0 ? null : Math.round((won / (won + lost)) * 100)

  /* ---------- Championnat: one line per encounter, its games on demand ---------- */
  const encounterRow = ({ encounter, category, pointsDelta: delta, games }) => {
    const encounterContext = { ...context, category }
    const singles = games.filter(({ type }) => type !== 'DOUBLE')
    const tally = {
      won: singles.filter(({ result }) => result === 'WON').length,
      lost: singles.filter(({ result }) => result === 'LOST').length,
    }
    return `
      <details class="row">
        <summary>
          <span class="row-when">${
            encounter.championshipDayNumber
              ? `<strong>J${escape(encounter.championshipDayNumber)}</strong> `
              : ''
          }<span class="muted">${escape(formatDate(encounter.played_at, false))}</span>
            <span class="badge">${escape(categoryLabels[category])}</span></span>
          <span class="row-what">${escape(encounter.homeTeam.name)}
            <strong>${escape(score(encounter.homeScore, encounter.awayScore))}</strong>
            ${escape(encounter.awayTeam.name)}</span>
          <span class="row-result">${record(tally)}</span>
          <span class="row-points">${pointsDelta(delta)}</span>
        </summary>
        <div class="row-details">
          ${
            games.length === 0
              ? '<p class="muted">Parties non publiées.</p>'
              : `<ul class="games">${games
                  .map(
                    (game) => `
                      <li>
                        ${resultPill(game.result)}
                        <span>${
                          game.type === 'DOUBLE'
                            ? `<span class="muted">Double${game.partner ? ` avec ${playerLink(game.partner, context)}` : ''} contre</span> `
                            : ''
                        }${players(game.opponents, context)}${
                          game.opponentPoints === null
                            ? ''
                            : ` <span class="muted">${escape(game.opponentPoints)} pts</span>`
                        }</span>
                        <span class="muted">${escape(game.setDetails ?? '')}</span>
                        <span class="num">${game.type === 'DOUBLE' ? '' : pointsDelta(game.pointsDelta)}</span>
                      </li>`
                  )
                  .join('')}</ul>`
          }
          <p>${encounterLink(encounter, encounterContext, 'Voir la feuille de match →')}</p>
        </div>
      </details>`
  }

  /* ---------- Critérium: one line per tour with its échelon and place ---------- */
  const tours = (criterium?.tours ?? []).flatMap((tour) =>
    tour.players
      .filter((entry) => entry.player.id === player.id)
      .map((entry) => ({ tour, entry }))
  )
  const tourRow = ({ tour, entry }) => `
    <details class="row">
      <summary>
        <span class="row-when"><strong>Tour ${tour.number}</strong>
          <span class="muted">${escape(formatTourDates(tour))}</span></span>
        <span class="row-what">${
          entry.division === null
            ? '<span class="muted">Échelon non publié</span>'
            : escape(entry.division)
        }</span>
        <span class="row-result">${record(entry)}</span>
        <span class="row-points">${
          entry.rank === null
            ? '<span class="muted">—</span>'
            : `<strong>${entry.rank}<sup>e</sup></strong>`
        }</span>
      </summary>
      <div class="row-details">
        <ul class="games">${entry.games
          .map(
            (game) => `
              <li>
                ${resultPill(game.result, game.forfeit)}
                <span>${escape(game.opponentName)}${
                  game.opponentPoints === null
                    ? ''
                    : ` <span class="muted">${escape(game.opponentPoints)} pts</span>`
                }</span>
              </li>`
          )
          .join('')}</ul>
      </div>
    </details>`

  /* ---------- Autres: the remaining individual games ---------- */
  const others = player.otherGames.filter(
    ({ event }) => !isCriteriumEvent(event)
  )
  const otherRow = (game) => `
    <div class="row">
      <div class="summary">
        <span class="row-when"><span class="muted">${escape(formatDate(game.playedOn, false))}</span></span>
        <span class="row-what">${resultPill(game.result, game.forfeit)}
          ${escape(game.opponentName)}${
            game.opponentPoints === null
              ? ''
              : ` <span class="muted">${escape(game.opponentPoints)} pts</span>`
          }</span>
        <span class="row-result muted">${escape(eventName(game.event))}</span>
        <span class="row-points">${pointsDelta(game.pointsDelta)}</span>
      </div>
    </div>`

  const tabs = [
    {
      key: 'championship',
      label: 'Championnat',
      count: player.encounters.length,
      body:
        player.encounters.length === 0
          ? '<p class="muted">Aucune rencontre jouée sur cette phase.</p>'
          : player.encounters.map(encounterRow).join(''),
    },
    {
      key: 'criterium',
      label: 'Critérium',
      count: tours.length,
      body:
        criterium === null
          ? '<p class="muted">Critérium indisponible.</p>'
          : tours.length === 0
            ? '<p class="muted">Aucun tour de Critérium fédéral cette saison.</p>'
            : tours.map(tourRow).join(''),
    },
    {
      key: 'others',
      label: 'Autres',
      count: others.length,
      body:
        others.length === 0
          ? '<p class="muted">Aucune partie d’autre compétition cette saison.</p>'
          : others.map(otherRow).join(''),
    },
  ]
  const selected = tabs.some(({ key }) => key === params.get('tab'))
    ? params.get('tab')
    : 'championship'

  app.innerHTML = `
    ${backLink}
    <div class="player-header">
      <h1>${escape(player.fullName)}</h1>
      <p class="muted">${escape(player.clubName)} · ${escape(player.points.toLocaleString('fr-FR'))} points · Saison ${escape(player.season)}
        · Phase ${player.phase}
        (<a href="#/player/${escape(player.id)}?${query({ ...context, phase: otherPhase })}">phase ${otherPhase}</a>)</p>
      ${
        player.teams.length === 0
          ? ''
          : `<p class="teams">${player.teams
              .map(
                ({ team, appearances }) =>
                  `<a class="badge" href="#/team/${escape(team.id)}?${query({ ...context, category: teamCategories.get(team.id) })}"
                     title="${appearances} rencontre${appearances > 1 ? 's' : ''}">${escape(team.name)}</a>`
              )
              .join('')}</p>`
      }
    </div>

    <div class="card stats">
      <div><strong>${record(singles)}</strong>en simple <span class="muted">(${singlesScope})</span></div>
      <div><strong>${winRate === null ? '<span class="muted">—</span>' : `${winRate} %`}</strong>de victoires</div>
      <div><strong>${pointsDelta(player.record.pointsDelta)}</strong>points sur la phase</div>
    </div>

    <nav class="tabs" role="tablist">${tabs
      .map(
        ({ key, label, count }) => `
          <button type="button" role="tab" data-tab="${key}"
            aria-selected="${key === selected}">${label} <span class="muted">${count}</span></button>`
      )
      .join('')}</nav>
    ${tabs
      .map(
        ({ key, body }) => `
          <section class="card rows" role="tabpanel" data-panel="${key}" ${key === selected ? '' : 'hidden'}>
            ${body}
          </section>`
      )
      .join('')}`

  /* Switching tab keeps the page: only the address remembers it, for the back button. */
  for (const button of app.querySelectorAll('[data-tab]')) {
    button.addEventListener('click', () => {
      const key = /** @type {HTMLElement} */ (button).dataset.tab
      for (const other of app.querySelectorAll('[data-tab]')) {
        other.setAttribute('aria-selected', String(other === button))
      }
      for (const panel of app.querySelectorAll('[data-panel]')) {
        ;/** @type {HTMLElement} */ (panel).hidden =
          /** @type {HTMLElement} */ (panel).dataset.panel !== key
      }
      history.replaceState(
        history.state,
        '',
        `#/player/${encodeURIComponent(player.id)}?${query({ ...context, tab: key })}`
      )
    })
  }
}

/* Names match the formats served by the API, which owns their dimensions. */
const posterFormats = [
  ['instagram-portrait', 'Instagram portrait (4:5)'],
  ['instagram-square', 'Instagram carré (1:1)'],
  ['instagram-story', 'Instagram story (9:16)'],
  ['facebook-square', 'Facebook carré (1:1)'],
  ['facebook-link', 'Facebook lien (1.91:1)'],
]

/* Each kind of poster is served by its own preview endpoint. */
const posterKinds = {
  encounters: {
    label: 'Rencontres',
    path: '/api/graphics/encounters-poster/preview',
    file: 'affiche',
  },
  'top-performances': {
    label: 'Top perfs',
    path: '/api/graphics/top-performances-poster/preview',
    file: 'top-perfs',
  },
  'day-insights': {
    label: 'Faits insolites',
    path: '/api/graphics/day-insights-poster/preview',
    file: 'faits-insolites',
  },
  'team-standings': {
    label: 'Point classements',
    path: '/api/graphics/team-standings-poster/preview',
    file: 'point-classements',
    /* Rankings are not tied to a championship day. */
    phaseWide: true,
  },
  'monthly-progression': {
    label: 'Top progressions du mois',
    path: '/api/graphics/monthly-progression-poster/preview',
    file: 'top-progressions',
    /* Built from the club ranking, not from a championship day. */
    club: true,
  },
  'season-progression': {
    label: 'Top progressions de la saison',
    path: '/api/graphics/season-progression-poster/preview',
    file: 'top-progressions-saison',
    club: true,
  },
  ...Object.fromEntries(
    [
      ['games', 'Perfs & contres', 'perfs-contres'],
      ['streaks', 'Séries', 'series'],
      ['progressions', 'Progressions & baisses', 'progressions-baisses'],
      ['counts', 'Nombre de perfs & contres', 'nombre-perfs-contres'],
    ].map(([theme, label, file]) => [
      `highlights-${theme}`,
      {
        label: `Tops & flops · ${label}`,
        path: '/api/graphics/highlights-poster/preview',
        file: `tops-flops-${file}`,
        club: true,
        highlights: true,
        /* Extra query parameters of the preview endpoint. */
        query: { theme },
      },
    ])
  ),
}

const renderPoster = async (params) => {
  const context = {
    season: params.get('season') ?? currentSeason(),
    phase: Number(params.get('phase') ?? currentPhase()),
    category: params.get('category') ?? 'senior',
    dayNumber: params.get('dayNumber') ?? undefined,
  }
  const kind = posterKinds[params.get('kind')]
    ? params.get('kind')
    : 'encounters'
  const options = {
    kind,
    format: params.get('format') ?? posterFormats[0][0],
    title: params.get('title') || undefined,
    subtitle: params.get('subtitle') || undefined,
  }
  const { kind: _kind, ...previewOptions } = options
  const clubPoster = posterKinds[kind].club === true
  const showDay =
    Boolean(context.dayNumber) && !clubPoster && !posterKinds[kind].phaseWide
  const { dayNumber: _dayNumber, ...phaseContext } = context
  const previewUrl = `${posterKinds[kind].path}?${query({
    ...(clubPoster ? {} : showDay ? context : phaseContext),
    ...posterKinds[kind].query,
    ...previewOptions,
  })}`

  app.innerHTML = `
    ${
      posterKinds[kind].highlights
        ? '<a href="#/highlights" class="back">← Retour aux tops &amp; flops</a>'
        : clubPoster
          ? '<a href="#/ranking" class="back">← Retour au classement du club</a>'
          : `<a href="#/calendar?${query({
              season: context.season,
              phase: context.phase,
              category: context.category,
            })}" class="back">← Retour au calendrier</a>`
    }
    <h1>${kind === 'encounters' ? 'Affiche' : escape(posterKinds[kind].label)}${showDay ? ` · Journée ${escape(context.dayNumber)}` : ''}</h1>
    <p class="muted">${
      clubPoster
        ? `Saison ${escape(currentSeason())}`
        : `${escape(categoryLabels[context.category])} · Phase ${context.phase} · Saison ${escape(context.season)}`
    }</p>
    <form class="poster-options card">
      <label>Affiche
        <select name="kind">${Object.entries(posterKinds)
          .map(
            ([name, { label }]) =>
              `<option value="${name}" ${name === kind ? 'selected' : ''}>${escape(label)}</option>`
          )
          .join('')}</select>
      </label>
      <label>Format
        <select name="format">${posterFormats
          .map(
            ([name, label]) =>
              `<option value="${name}" ${name === options.format ? 'selected' : ''}>${escape(label)}</option>`
          )
          .join('')}</select>
      </label>
      <label>Titre
        <input type="text" name="title" maxlength="80" placeholder="Automatique" value="${escape(options.title)}" />
      </label>
      <label>Sous-titre
        <input type="text" name="subtitle" maxlength="120" placeholder="Automatique" value="${escape(options.subtitle)}" />
      </label>
      <div class="poster-buttons">
        <button type="submit">Mettre à jour</button>
        <button type="button" data-download disabled>Télécharger le PNG</button>
      </div>
    </form>
    ${
      kind === 'encounters'
        ? `<section class="card caption-card">
            <h2>Texte pour accompagner la publication</h2>
            <p class="muted">Proposition basée sur les résultats du club, modifiable avant de la copier.</p>
            <label for="poster-caption">Légende</label>
            <textarea id="poster-caption" data-caption rows="9" placeholder="Génération du texte…"></textarea>
            <div class="caption-actions">
              <button type="button" data-copy-caption disabled>Copier le texte</button>
              <span class="muted" data-caption-status role="status"></span>
            </div>
          </section>`
        : ''
    }
    <p class="error" data-poster-error hidden></p>
    <div class="poster-frame"><iframe title="Aperçu de l'affiche" src="${escape(previewUrl)}"></iframe></div>`

  const form = app.querySelector('form')
  const frame = /** @type {HTMLElement} */ (app.querySelector('.poster-frame'))
  const iframe = frame.querySelector('iframe')
  const download = /** @type {HTMLButtonElement} */ (
    app.querySelector('[data-download]')
  )
  const errorBox = /** @type {HTMLElement} */ (
    app.querySelector('[data-poster-error]')
  )
  const caption = /** @type {HTMLTextAreaElement | null} */ (
    app.querySelector('[data-caption]')
  )
  const captionStatus = app.querySelector('[data-caption-status]')
  const copyCaption = /** @type {HTMLButtonElement} */ (
    app.querySelector('[data-copy-caption]')
  )

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    location.hash = `#/poster?${query({
      ...context,
      ...Object.fromEntries(
        [...new FormData(form)].filter(([, value]) => value !== '')
      ),
    })}`
  })

  /* The document is laid out at its real size, the frame only scales it down on screen. */
  const size = () => {
    const body = iframe.contentDocument?.body
    return { width: body?.offsetWidth ?? 0, height: body?.offsetHeight ?? 0 }
  }
  const fit = () => {
    const { width, height } = size()
    if (width === 0) {
      return
    }
    const scale = Math.min(
      1,
      frame.parentElement.clientWidth / width,
      (window.innerHeight * 0.8) / height
    )
    iframe.style.width = `${width}px`
    iframe.style.height = `${height}px`
    iframe.style.transform = `scale(${scale})`
    frame.style.width = `${width * scale}px`
    frame.style.height = `${height * scale}px`
  }

  iframe.addEventListener('load', async () => {
    const doc = iframe.contentDocument
    if (
      doc?.contentType !== 'text/html' ||
      doc.querySelector('.poster') === null
    ) {
      errorBox.textContent = "L'affiche n'a pas pu être générée."
      errorBox.hidden = false
      return
    }
    await doc.fonts.ready
    fit()
    download.disabled = false
  })
  window.addEventListener('resize', fit)
  window.addEventListener(
    'hashchange',
    () => window.removeEventListener('resize', fit),
    {
      once: true,
    }
  )

  download.addEventListener('click', async () => {
    download.disabled = true
    errorBox.hidden = true
    try {
      const { domToPng } = await import('/vendor/modern-screenshot/index.mjs')
      const { width, height } = size()
      const dataUrl = await domToPng(iframe.contentDocument.body, {
        width,
        height,
        scale: 1,
        // The clone lands in a fresh document whose default body margin would shift the poster.
        style: { margin: '0' },
      })
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = `${posterKinds[kind].file}-${showDay ? `j${context.dayNumber}-` : ''}${options.format}.png`
      link.click()
    } catch (error) {
      errorBox.textContent = `Export impossible : ${error.message}`
      errorBox.hidden = false
    } finally {
      download.disabled = false
    }
  })

  // Awaited last: the iframe load listener must be attached before any await.
  if (caption !== null) {
    try {
      const generated = await api(
        `/api/graphics/encounters-caption?${query(context)}`
      )
      caption.value = generated.text
      copyCaption.disabled = false
    } catch (error) {
      captionStatus.textContent = `Le texte n'a pas pu être généré : ${error.message}`
    }

    copyCaption.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(caption.value)
        captionStatus.textContent = 'Texte copié !'
      } catch (error) {
        captionStatus.textContent = `Copie impossible : ${error.message}`
      }
    })
  }
}

const rankBadge = (rank) =>
  `<span class="rank-badge${rank <= 3 ? ` podium-${rank}` : ''}">${rank}</span>`

const rankMove = (move) =>
  move === 0 || Number.isNaN(move)
    ? ''
    : `<span class="rank-move ${move > 0 ? 'up' : 'down'}" title="${
        move > 0 ? 'Gagne' : 'Perd'
      } ${Math.abs(move)} place${Math.abs(move) > 1 ? 's' : ''} depuis le début de saison">${
        move > 0 ? '▲' : '▼'
      }${Math.abs(move)}</span>`

const deltaPill = (points) =>
  `<span class="delta-pill ${points > 0 ? 'up' : points < 0 ? 'down' : ''}">${
    points > 0 ? '+' : ''
  }${escape(points.toLocaleString('fr-FR'))}</span>`

/** Place of each player on the points of the start of the season, ties sharing it. */
const initialRanksOf = (players) => {
  const sorted = [...players].sort(
    (left, right) => right.initialPoints - left.initialPoints
  )
  const ranks = new Map()
  sorted.forEach((entry, index) => {
    const previous = sorted[index - 1]
    ranks.set(
      entry.player.id,
      previous?.initialPoints === entry.initialPoints
        ? ranks.get(previous.player.id)
        : index + 1
    )
  })
  return ranks
}

const renderRanking = async () => {
  const ranking = await api('/api/players/ranking')
  const initialRanks = initialRanksOf(ranking.players)
  const context = { season: ranking.season, phase: currentPhase() }
  const syncedAt =
    ranking.syncedAt === null
      ? 'parties jamais synchronisées'
      : `parties synchronisées le ${new Date(ranking.syncedAt).toLocaleString(
          'fr-FR',
          { dateStyle: 'short', timeStyle: 'short' }
        )}`

  app.innerHTML = `
    <h1>Classement du club</h1>
    <p class="muted">${escape(ranking.clubName ?? ranking.clubNumber)} · Saison ${escape(ranking.season)}
      · ${escape(syncedAt)}</p>
    <p class="muted">Les points virtuels ajoutent aux points mensuels la valeur des parties
      pas encore validées par la fédération, toutes compétitions confondues.</p>
    <p>
      <a href="#/poster?${query({ kind: 'monthly-progression' })}">Affiche du top 5 des progressions du mois</a>
      · <a href="#/poster?${query({ kind: 'season-progression' })}">Affiche du top 5 des progressions de la saison</a>
    </p>
    ${
      ranking.players.length === 0
        ? '<p class="card muted">Aucun joueur : lance une synchronisation FFTT pour télécharger les parties.</p>'
        : `<table class="ranking">
            <thead><tr><th>#</th><th>Joueur</th>
              <th class="num secondary">Début saison</th><th class="num secondary">Mensuels</th>
              <th class="num virtual">Virtuels</th><th class="num">Saison</th>
              <th class="num">Parties</th></tr></thead>
            <tbody>${ranking.players
              .map(
                (entry) => `
                  <tr data-href="#/player/${escape(entry.player.id)}?${query(context)}">
                    <td class="rank">${rankBadge(entry.rank)}${rankMove(initialRanks.get(entry.player.id) - entry.rank)}</td>
                    <td class="name">${playerLink(entry.player, context)}</td>
                    <td class="num secondary">${escape(entry.initialPoints.toLocaleString('fr-FR'))}</td>
                    <td class="num secondary">${escape(entry.monthlyPoints.toLocaleString('fr-FR'))}</td>
                    <td class="num virtual">${escape(entry.virtualPoints.toLocaleString('fr-FR'))}</td>
                    <td class="num">${deltaPill(entry.seasonPoints)}</td>
                    <td class="num">${entry.playedGames}${
                      entry.pendingGames === 0
                        ? ''
                        : ` <span class="pending" title="${entry.pendingGames} partie${
                            entry.pendingGames > 1 ? 's' : ''
                          } pas encore validée${entry.pendingGames > 1 ? 's' : ''}">${entry.pendingGames} ⏳</span>`
                    }</td>
                  </tr>`
              )
              .join('')}</tbody>
          </table>`
    }`

  // The whole row leads to the player, the name staying a real link.
  for (const row of app.querySelectorAll('table.ranking tr[data-href]')) {
    row.addEventListener('click', (event) => {
      if (!(/** @type {HTMLElement} */ (event.target).closest('a'))) {
        location.hash = /** @type {HTMLElement} */ (row).dataset.href ?? ''
      }
    })
  }
}

const formatTourDates = ({ start, end }) =>
  start === end
    ? formatDate(`${start}T00:00:00Z`, false)
    : formatWeekend({ start, end })

const renderCriterium = async (params) => {
  const season = params.get('season') ?? currentSeason()
  const criterium = await api(`/api/players/criterium?${query({ season })}`)
  const context = { season: criterium.season, phase: currentPhase() }
  const coefficient = criterium.coefficient.toLocaleString('fr-FR')

  const games = (list) => `
    <details>
      <summary>${list.length} partie${list.length > 1 ? 's' : ''}</summary>
      <ul class="criterium-games">${list
        .map(
          (game) => `
            <li>
              <span class="${game.forfeit ? 'muted' : game.result === 'WON' ? 'won' : 'lost'}">${
                game.forfeit ? 'Forfait' : game.result === 'WON' ? 'V' : 'D'
              }</span>
              ${escape(game.opponentName)}${
                game.opponentPoints === null
                  ? ''
                  : ` <span class="muted">(${escape(game.opponentPoints)} pts)</span>`
              }
            </li>`
        )
        .join('')}</ul>
    </details>`

  /** Players come sorted by échelon then place: keep that order per échelon. */
  const byDivision = (players) => {
    /** @type {Map<string | null, any[]>} */
    const groups = new Map()
    for (const entry of players) {
      groups.set(entry.division, [...(groups.get(entry.division) ?? []), entry])
    }
    return [...groups]
  }

  const division = ([name, players]) => `
    <h3>${name === null ? '<span class="muted">Échelon non publié</span>' : escape(name)}</h3>
    <table class="criterium-table">
      <thead><tr><th class="num">Place</th><th>Joueur</th><th class="num">Points</th>
        <th class="num">V</th><th class="num">D</th><th>Parties</th></tr></thead>
      <tbody>${players
        .map(
          (entry) => `
            <tr>
              <td class="num">${entry.rank === null ? '<span class="muted">—</span>' : `${entry.rank}<sup>e</sup>`}</td>
              <td>${playerLink(entry.player, context)}</td>
              <td class="num">${escape(entry.player.points.toLocaleString('fr-FR'))}</td>
              <td class="num">${entry.won}</td>
              <td class="num">${entry.lost}</td>
              <td>${games(entry.games)}</td>
            </tr>`
        )
        .join('')}</tbody>
    </table>`

  const back = `<a href="#/?${query({ season: criterium.season })}" class="back">← Championnats</a>`
  const header = `
    <p class="muted">${escape(criterium.clubName ?? criterium.clubNumber)} · Saison ${escape(criterium.season)}
      · coefficient ${escape(coefficient)}</p>`
  const dates = ({ start, end }) =>
    start === null ? 'À venir' : formatTourDates({ start, end })
  const selected = params.get('tour')

  if (selected === null) {
    app.innerHTML = `
      ${back}
      <h1>Critérium fédéral</h1>
      ${header}
      <nav class="championships">${criterium.tours
        .map(
          (tour) => `
            <a class="championship card ${tour.players.length === 0 ? 'empty' : ''}"
               href="#/criterium?${query({ season: criterium.season, tour: tour.number })}">
              <strong>Tour ${tour.number}</strong>
              <span class="muted">${escape(dates(tour))}</span>
              <span class="summary muted">${
                tour.players.length === 0
                  ? tour.start === null
                    ? 'Pas encore joué'
                    : 'Aucun joueur du club'
                  : `${tour.players.length} joueur${tour.players.length > 1 ? 's' : ''}`
              }</span>
            </a>`
        )
        .join('')}</nav>`
    return
  }

  const tour = criterium.tours.find(({ number }) => String(number) === selected)
  if (tour === undefined) {
    throw new Error('Élément introuvable.')
  }
  app.innerHTML = `
    <a href="#/criterium?${query({ season: criterium.season })}" class="back">← Tours</a>
    <h1>Critérium fédéral · Tour ${tour.number}</h1>
    <p class="muted">${escape(dates(tour))}</p>
    <section class="card">${
      tour.players.length === 0
        ? `<p class="muted">${
            tour.start === null
              ? 'Pas encore joué.'
              : 'Aucun joueur du club sur ce tour.'
          }</p>`
        : byDivision(tour.players).map(division).join('')
    }</section>
    <p class="muted">L'échelon et la place viennent des classements publiés par la FFTT.</p>`
}

const formatPoints = (points) => escape(points.toLocaleString('fr-FR'))
const formatDay = (day) => formatDate(`${day}T00:00:00Z`, false)

const highlightList = (entries, render) =>
  entries.length === 0
    ? '<p class="muted">Rien pour l’instant.</p>'
    : `<ol class="highlight-list">${entries
        .map(
          (entry, index) => `
            <li>
              ${rankBadge(index + 1)}
              <div class="highlight-what">${render(entry)}</div>
            </li>`
        )
        .join('')}</ol>`

const renderHighlights = async () => {
  const highlights = await api('/api/players/highlights')
  const context = { season: highlights.season, phase: currentPhase() }
  const player = (entry) =>
    `<strong>${playerLink(entry.player, context)}</strong>`
  const value = (text, tone = '') =>
    `<span class="highlight-value ${tone}">${text}</span>`

  const game = (entry) => `
    <div>${player(entry)}
      <span class="muted">(${formatPoints(entry.playerPoints)} pts)</span>
      ${entry.pointsDelta < 0 ? 'battu par' : 'bat'} ${escape(entry.opponentName)}
      <span class="muted">(${formatPoints(entry.opponentPoints)} pts)</span></div>
    <div class="muted">${escape(formatDay(entry.playedOn))}${
      entry.event === null ? '' : ` · ${escape(entry.event)}`
    } · ${deltaPill(entry.pointsDelta)}${entry.validated ? '' : ' ⏳'}</div>
    ${value(`${formatPoints(entry.pointsDifference)} pts d’écart`, entry.pointsDelta < 0 ? 'down' : 'up')}`

  const streak = (tone, label) => (entry) => `
    <div>${player(entry)}${entry.ongoing ? ' <span class="badge">en cours</span>' : ''}</div>
    <div class="muted">${
      entry.from === entry.to
        ? `le ${escape(formatDay(entry.from))}`
        : `du ${escape(formatDay(entry.from))} au ${escape(formatDay(entry.to))}`
    }</div>
    ${value(`${entry.length} ${label}${entry.length > 1 ? 's' : ''}`, tone)}`

  const progression = (entry) => `
    <div>${player(entry)}</div>
    <div class="muted">${formatPoints(entry.initialPoints)} → ${formatPoints(entry.virtualPoints)} pts</div>
    ${value(deltaPill(entry.seasonPoints))}`

  const count = (tone, label) => (entry) => `
    <div>${player(entry)}</div>
    <div class="muted">sur ${entry.games} partie${entry.games > 1 ? 's' : ''}</div>
    ${value(`${entry.count} ${label}${entry.count > 1 ? 's' : ''}`, tone)}`

  const pairs = [
    [
      ['🚀 Plus grosses perfs', highlights.perfs, game],
      ['💥 Plus grosses contres', highlights.contres, game],
    ],
    [
      [
        '🔥 Plus longues séries de victoires',
        highlights.winStreaks,
        streak('up', 'victoire'),
      ],
      [
        '🧊 Plus longues séries de défaites',
        highlights.lossStreaks,
        streak('down', 'défaite'),
      ],
    ],
    [
      ['📈 Meilleures progressions', highlights.progressions, progression],
      ['📉 Plus fortes baisses', highlights.regressions, progression],
    ],
    [
      ['⭐ Le plus de perfs', highlights.mostPerfs, count('up', 'perf')],
      [
        '😬 Le plus de contres',
        highlights.mostContres,
        count('down', 'contre'),
      ],
    ],
  ]

  const syncedAt =
    highlights.syncedAt === null
      ? 'parties jamais synchronisées'
      : `parties synchronisées le ${new Date(
          highlights.syncedAt
        ).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`

  app.innerHTML = `
    <h1>Tops &amp; flops</h1>
    <p class="muted">${escape(highlights.clubName ?? highlights.clubNumber)} · Saison ${escape(highlights.season)}
      · ${escape(syncedAt)}</p>
    <p class="muted">Toutes compétitions confondues, forfaits exclus. L’écart se mesure avec les points
      mensuels du joueur au moment de la partie ; ⏳ marque une partie pas encore validée, aux points estimés.</p>
    <p>Affiches : ${Object.entries(posterKinds)
      .filter(([, poster]) => poster.highlights)
      .map(
        ([kind, poster]) =>
          `<a href="#/poster?${query({ kind })}">${escape(poster.label)}</a>`
      )
      .join(' · ')}</p>
    <div class="highlights-head"><h2>Top</h2><h2>Flop</h2></div>
    ${pairs
      .map(
        (pair) => `
          <div class="highlights-pair">${pair
            .map(
              ([title, entries, render], index) => `
                <section class="card highlight-card ${index === 0 ? 'top' : 'flop'}">
                  <h3>${title}</h3>
                  ${highlightList(entries, render)}
                </section>`
            )
            .join('')}</div>`
      )
      .join('')}`
}

/* ---------- Router ---------- */

/** @type {[RegExp, (match: RegExpMatchArray, params: URLSearchParams) => void | Promise<void>][]} */
const routes = [
  [/^\/?$/, (_, params) => renderHome(params)],
  [/^\/calendar$/, (_, params) => renderCalendar(params)],
  [/^\/encounter\/([^/]+)$/, ([, id], params) => renderEncounter(id, params)],
  [/^\/team\/([^/]+)$/, ([, id], params) => renderTeam(id, params)],
  [/^\/player\/([^/]+)$/, ([, id], params) => renderPlayer(id, params)],
  [/^\/poster$/, (_, params) => renderPoster(params)],
  [/^\/ranking$/, () => renderRanking()],
  [/^\/criterium$/, (_, params) => renderCriterium(params)],
  [/^\/highlights$/, () => renderHighlights()],
]

const route = async () => {
  const [path, search = ''] = location.hash.replace(/^#/, '').split('?')
  const params = new URLSearchParams(search)
  const match = routes
    .map(
      ([pattern, render]) =>
        /** @type {const} */ ([path.match(pattern), render])
    )
    .find(([found]) => found !== null)

  window.scrollTo(0, 0)
  if (match === undefined) {
    app.innerHTML =
      '<p class="error">Page inconnue.</p><a href="#/">Accueil</a>'
    return
  }

  app.innerHTML = '<p class="muted">Chargement…</p>'
  try {
    await loadClubName()
    await match[1](match[0], params)
  } catch (error) {
    app.innerHTML = `${backLink}<p class="error">${escape(error.message)}</p>`
  }
}

window.addEventListener('hashchange', route)
route()

/* ---------- FFTT synchronization ---------- */

const syncButton = /** @type {HTMLButtonElement} */ (
  document.querySelector('[data-sync]')
)
const syncForce = /** @type {HTMLInputElement} */ (
  document.querySelector('[data-sync-force]')
)
const syncStatus = /** @type {HTMLElement} */ (
  document.querySelector('[data-sync-status]')
)

const showSyncStatus = (html, kind) => {
  syncStatus.className = `sync-status ${kind}`
  syncStatus.innerHTML = `<span>${html}</span>
    <button type="button" class="close" aria-label="Fermer">×</button>`
  syncStatus.hidden = false
  syncStatus.querySelector('.close').addEventListener('click', () => {
    syncStatus.hidden = true
  })
}

const syncKeyStorage = 'tt-api.fftt-sync-api-key'

/* The key lives for the browser tab only, and is asked for again once refused. */
const synchronizationKey = () => {
  const stored = sessionStorage.getItem(syncKeyStorage)
  if (stored) {
    return stored
  }
  const entered = window
    .prompt('Clé d’API de synchronisation FFTT (FFTT_SYNC_API_KEY) :')
    ?.trim()
  if (!entered) {
    return null
  }
  sessionStorage.setItem(syncKeyStorage, entered)
  return entered
}

const runSynchronization = async ({ button, url, body, pending, success }) => {
  const key = synchronizationKey()
  if (key === null) {
    showSyncStatus(
      'Synchronisation annulée : une clé d’API est requise.',
      'failure'
    )
    return
  }

  const label = button.querySelector('[data-label]')
  const idleLabel = label.textContent
  button.disabled = true
  button.classList.add('loading')
  label.textContent = 'Synchronisation…'
  showSyncStatus(pending, 'pending')

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
    })
    const summary = await response.json().catch(() => ({}))
    if (response.status === 401) {
      sessionStorage.removeItem(syncKeyStorage)
      throw new Error(
        'clé d’API refusée, elle sera redemandée au prochain essai.'
      )
    }
    if (response.status === 429) {
      throw new Error('trop de synchronisations récentes, réessayez plus tard.')
    }
    if (!response.ok) {
      throw new Error(summary.error ?? `L'API a répondu ${response.status}.`)
    }

    showSyncStatus(success(summary), 'success')
    await route()
  } catch (error) {
    showSyncStatus(
      `Échec de la synchronisation : ${escape(error.message)}`,
      'failure'
    )
  } finally {
    button.disabled = false
    button.classList.remove('loading')
    label.textContent = idleLabel
  }
}

syncButton.addEventListener('click', () => {
  const force = syncForce.checked
  return runSynchronization({
    button: syncButton,
    url: '/api/fftt/synchronization',
    body: force ? { force: true } : {},
    pending: force
      ? 'Synchronisation complète en cours avec la FFTT, cela peut prendre plusieurs minutes.'
      : 'Synchronisation en cours avec la FFTT, cela peut prendre quelques minutes.',
    success: (summary) =>
      `Synchronisation terminée · saison ${escape(summary.season)} :
        ${summary.encounters} rencontres, ${summary.matches} parties,
        ${summary.teams} équipes, ${summary.players} joueurs${
          summary.skippedSheets > 0
            ? ` · ${summary.skippedSheets} feuilles déjà complètes non re-téléchargées`
            : ''
        }.`,
  })
})
