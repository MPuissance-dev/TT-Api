import assert from 'node:assert/strict'
import test from 'node:test'
import { createFfttClient } from './client.js'

test('listPlayersByClub requests and maps the FFTT XML response', async () => {
  const originalFetch = globalThis.fetch
  let requestedUrl = ''

  globalThis.fetch = async (input) => {
    requestedUrl = String(input)
    return new Response(`
      <joueurs>
        <joueur>
          <licence>4412345678</licence>
          <nom>Martin</nom>
          <prenom>Alice</prenom>
          <club>44123456</club>
          <nclub>Mellinet TT</nclub>
          <clast>12</clast>
        </joueur>
      </joueurs>
    `)
  }

  try {
    const players = await createFfttClient({
      applicationCode: 'A001',
      password: 'password',
      serie: 'ABCDEFGHIJKLMNO',
      endpoint: 'https://example.test/players',
    }).listPlayersByClub('44123456')

    assert.deepEqual(players, [
      {
        licenseNumber: '4412345678',
        firstName: 'Alice',
        lastName: 'Martin',
        clubName: 'Mellinet TT',
        clubNumber: '44123456',
        ranking: '12',
      },
    ])

    const url = new URL(requestedUrl)
    assert.equal(url.searchParams.get('club'), '44123456')
    assert.equal(url.searchParams.get('id'), 'A001')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('listPools extracts the pool identifier from the result link', async () => {
  const originalFetch = globalThis.fetch

  globalThis.fetch = async () =>
    new Response(`
      <liste>
        <poule>
          <libelle>Poule A</libelle>
          <lien>https://www.fftt.com/mobile/pxml/xml_result_equ.php?action=classement&amp;auto=1&amp;D1=6789&amp;cx_poule=112233</lien>
        </poule>
      </liste>
    `)

  try {
    const pools = await createFfttClient({
      applicationCode: 'A001',
      password: 'password',
      serie: 'ABCDEFGHIJKLMNO',
    }).listPools('6789')

    assert.equal(pools.length, 1)
    assert.equal(pools[0]?.externalId, '112233')
    assert.equal(pools[0]?.divisionExternalId, '6789')
    assert.ok(
      (pools[0]?.externalId.length ?? 0) <= 32,
      'the identifier must fit the pools.fftt_id column'
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

const rankingXml = (teams: [number, string, number][]) => `
  <liste>${teams
    .map(
      ([rank, team, points]) => `
    <classement>
      <poule>Poule 1</poule><clt>${String(rank)}</clt><equipe>${team}</equipe>
      <joue>5</joue><pts>${String(points)}</pts><numero>44000000</numero>
    </classement>`
    )
    .join('')}
  </liste>`

const rankingClient = () =>
  createFfttClient({
    applicationCode: 'A001',
    password: 'password',
    serie: 'ABCDEFGHIJKLMNO',
  })

test('listPoolRankings reads the current standing, not the pool draw', async () => {
  const originalFetch = globalThis.fetch
  const actions: (string | null)[] = []

  globalThis.fetch = async (input) => {
    const action = new URL(String(input)).searchParams.get('action')
    actions.push(action)
    return new Response(
      action === 'classement'
        ? rankingXml([
            [1, 'MESANGER 1', 13],
            [2, 'MELLINET 1', 5],
          ])
        : rankingXml([
            [1, 'MELLINET 1', 5],
            [2, 'MESANGER 1', 13],
          ])
    )
  }

  try {
    const rankings = await rankingClient().listPoolRankings('263395', '1502601')

    assert.deepEqual(actions, ['classement'])
    assert.deepEqual(
      rankings.map((ranking) => [ranking.rank, ranking.teamLabel]),
      [
        [1, 'MESANGER 1'],
        [2, 'MELLINET 1'],
      ]
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('listPoolRankings falls back on the pool draw without a standing yet', async () => {
  const originalFetch = globalThis.fetch
  const actions: (string | null)[] = []

  globalThis.fetch = async (input) => {
    const action = new URL(String(input)).searchParams.get('action')
    actions.push(action)
    return new Response(
      action === 'classement'
        ? '<liste></liste>'
        : rankingXml([[1, 'MELLINET 1', 0]])
    )
  }

  try {
    const rankings = await rankingClient().listPoolRankings('263395', '1502601')

    assert.deepEqual(actions, ['classement', 'initial'])
    assert.equal(rankings[0]?.teamLabel, 'MELLINET 1')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('decodes the ISO-8859-1 responses of the FFTT', async () => {
  const originalFetch = globalThis.fetch
  const body = Buffer.from(
    '<?xml version="1.0" encoding="ISO-8859-1"?><liste><joueur><licence>1</licence>' +
      '<nom>LEFÈVRE</nom><prenom>Inès</prenom><club>44123456</club><nclub>Réze</nclub></joueur></liste>',
    'latin1'
  )

  globalThis.fetch = async () =>
    new Response(body, {
      headers: { 'content-type': 'application/xml;charset=ISO-8859-1' },
    })

  try {
    const players = await createFfttClient({
      applicationCode: 'A001',
      password: 'password',
      serie: 'ABCDEFGHIJKLMNO',
    }).listPlayersByClub('44123456')

    assert.equal(players[0]?.firstName, 'Inès')
    assert.equal(players[0]?.lastName, 'LEFÈVRE')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('getEncounterDetails accepts a result sheet with a missing player', async () => {
  const originalFetch = globalThis.fetch

  globalThis.fetch = async () =>
    new Response(`
      <liste>
        <resultat><equa>Mellinet TT 1</equa><equb>St Herblain TT 2</equb></resultat>
        <joueur><xja>MARTIN Alice</xja><xca>F 12</xca><xjb>DURAND Bob</xjb></joueur>
        <joueur><xja>BERNARD Chloe</xja><xjb></xjb></joueur>
        <partie><ja>BERNARD Chloe</ja><scorea>-</scorea><scoreb>-</scoreb></partie>
      </liste>
    `)

  try {
    const details = await createFfttClient({
      applicationCode: 'A001',
      password: 'password',
      serie: 'ABCDEFGHIJKLMNO',
    }).getEncounterDetails({
      isReturn: '0',
      phase: '1',
      result1: '0',
      result2: '0',
      encounterId: '1',
      team1: 'a',
      team2: 'b',
      teamId1: '1',
      teamId2: '2',
    })

    assert.equal(details.players.length, 2)
    assert.equal(details.players[0]?.awayPlayerLabel, 'DURAND Bob')
    assert.equal(details.players[1]?.homePlayerLabel, 'BERNARD Chloe')
    assert.equal(details.players[1]?.awayPlayerLabel, undefined)
    assert.equal(details.games[0]?.awayPlayerLabel, undefined)
  } finally {
    globalThis.fetch = originalFetch
  }
})

const rosterResponse = () =>
  new Response(`
    <joueurs>
      <joueur>
        <licence>4412345678</licence>
        <nom>Martin</nom>
        <prenom>Alice</prenom>
        <club>44123456</club>
        <nclub>Mellinet TT</nclub>
        <clast>12</clast>
      </joueur>
    </joueurs>
  `)

const testClient = (overrides: Record<string, unknown> = {}) =>
  createFfttClient({
    applicationCode: 'A001',
    password: 'password',
    serie: 'ABCDEFGHIJKLMNO',
    endpoint: 'https://example.test/players',
    retryDelayMs: 0,
    sleep: async () => {
      /* empty */
    },
    ...overrides,
  })

test('a temporary FFTT failure is retried', async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0

  globalThis.fetch = async () => {
    attempts += 1
    return attempts < 3 ? new Response('', { status: 503 }) : rosterResponse()
  }

  try {
    const players = await testClient().listPlayersByClub('44123456')

    assert.equal(attempts, 3)
    assert.equal(players.length, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a rejected FFTT request is not retried', async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0

  globalThis.fetch = async () => {
    attempts += 1
    return new Response('', { status: 403 })
  }

  try {
    await assert.rejects(
      () => testClient().listPlayersByClub('44123456'),
      /status 403/
    )
    assert.equal(attempts, 1, 'a refused request will never succeed')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a functional FFTT error is not retried', async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0

  globalThis.fetch = async () => {
    attempts += 1
    return new Response('<erreur>Numero de club inconnu</erreur>')
  }

  try {
    await assert.rejects(
      () => testClient().listPlayersByClub('00000000'),
      /returned an error/
    )
    assert.equal(attempts, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a new signature is computed for every attempt', async () => {
  const originalFetch = globalThis.fetch
  const timestamps: (string | null)[] = []

  globalThis.fetch = async (input) => {
    timestamps.push(new URL(String(input)).searchParams.get('tm'))
    return timestamps.length < 2
      ? new Response('', { status: 500 })
      : rosterResponse()
  }

  try {
    await testClient({
      sleep: async () => new Promise((resolve) => setTimeout(resolve, 5)),
    }).listPlayersByClub('44123456')

    assert.equal(timestamps.length, 2)
    assert.notEqual(
      timestamps[0],
      timestamps[1],
      'the FFTT rejects a replayed timestamp'
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the FFTT is never asked more than the configured number of requests at once', async () => {
  const originalFetch = globalThis.fetch
  let running = 0
  let peak = 0

  globalThis.fetch = async () => {
    running += 1
    peak = Math.max(peak, running)
    await new Promise((resolve) => setTimeout(resolve, 5))
    running -= 1
    return rosterResponse()
  }

  try {
    const client = testClient({ maxConcurrentRequests: 2 })
    await Promise.all(
      Array.from({ length: 6 }, () => client.listPlayersByClub('44123456'))
    )

    assert.equal(peak, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a rate limited FFTT request is retried after the delay it asks for', async () => {
  const originalFetch = globalThis.fetch
  const naps: number[] = []
  let attempts = 0

  globalThis.fetch = async () => {
    attempts += 1
    return attempts < 3
      ? new Response('', { status: 429, headers: { 'retry-after': '2' } })
      : rosterResponse()
  }

  try {
    const players = await testClient({
      minRequestIntervalMs: 0,
      sleep: async (delayMs: number) => {
        naps.push(delayMs)
      },
    }).listPlayersByClub('44123456')

    assert.equal(attempts, 3)
    assert.equal(players.length, 1)
    assert.equal(naps.length, 2)
    for (const delayMs of naps) {
      assert.ok(
        delayMs > 1_500 && delayMs <= 2_000,
        `Retry-After is honoured, waited ${delayMs}ms`
      )
    }
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a rate limit holds back the requests that have not left yet', async () => {
  const originalFetch = globalThis.fetch
  const naps: number[] = []
  let attempts = 0

  globalThis.fetch = async () => {
    attempts += 1
    return attempts === 1
      ? new Response('', { status: 429, headers: { 'retry-after': '3' } })
      : rosterResponse()
  }

  try {
    const client = testClient({
      maxConcurrentRequests: 1,
      minRequestIntervalMs: 0,
      sleep: async (delayMs: number) => {
        naps.push(delayMs)
      },
    })

    await Promise.all([
      client.listPlayersByClub('44123456'),
      client.listPlayersByClub('44123456'),
    ])

    assert.equal(attempts, 3, 'the refused request was sent again')
    assert.equal(
      naps.filter((delayMs) => delayMs > 2_500).length,
      2,
      'the queued request waits for the cooldown, not only the retry'
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a rate limit without a delay falls back on the configured cooldown', async () => {
  const originalFetch = globalThis.fetch
  const naps: number[] = []
  let attempts = 0

  globalThis.fetch = async () => {
    attempts += 1
    return attempts === 1 ? new Response('', { status: 429 }) : rosterResponse()
  }

  try {
    await testClient({
      minRequestIntervalMs: 0,
      rateLimitCooldownMs: 7_000,
      sleep: async (delayMs: number) => {
        naps.push(delayMs)
      },
    }).listPlayersByClub('44123456')

    assert.equal(naps.length, 1)
    assert.ok(
      (naps[0] ?? 0) > 6_500 && (naps[0] ?? 0) <= 7_000,
      'the configured cooldown is applied'
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

const withResponse = async <Result>(
  body: string,
  run: (client: ReturnType<typeof createFfttClient>) => Promise<Result>
): Promise<{ result: Result; url: URL }> => {
  const originalFetch = globalThis.fetch
  let requestedUrl = ''
  globalThis.fetch = async (input) => {
    requestedUrl = String(input)
    return new Response(body)
  }

  try {
    const result = await run(
      createFfttClient({
        applicationCode: 'A001',
        password: 'password',
        serie: 'ABCDEFGHIJKLMNO',
      })
    )
    return { result, url: new URL(requestedUrl) }
  } finally {
    globalThis.fetch = originalFetch
  }
}

test('listLicensesByClub maps the monthly and initial points', async () => {
  const { result } = await withResponse(
    `<liste><licence><idlicence>38057</idlicence><licence>4419882</licence><nom>BUCHY</nom>
      <prenom>Remi</prenom><numclub>12440004</numclub><nomclub>MELLINET</nomclub><type>T</type>
      <point>806</point><pointm>806</pointm><apointm>826.84</apointm><initm>906.</initm></licence></liste>`,
    (client) => client.listLicensesByClub('12440004')
  )

  assert.equal(result[0]?.licenseNumber, '4419882')
  assert.equal(result[0]?.monthlyPoints, 806)
  assert.equal(result[0]?.previousMonthlyPoints, 826.84)
  assert.equal(result[0]?.initialPoints, 906)
})

test('listValidatedGames maps the games validated by the federation', async () => {
  const { result, url } = await withResponse(
    `<liste><partie><licence>4419882</licence><advlic>448406</advlic><vd>D</vd>
      <numjourn>19</numjourn><codechamp>+</codechamp><date>21/05/2026</date><advsexe>M</advsexe>
      <advnompre>MARTINEAU Lilian</advnompre><pointres>-0.375</pointres><coefchamp>0.75</coefchamp>
      <advclaof>12</advclaof><idpartie>13432005</idpartie></partie></liste>`,
    (client) => client.listValidatedGames('4419882')
  )

  assert.equal(url.pathname.endsWith('/xml_partie_mysql.php'), true)
  assert.equal(url.searchParams.get('licence'), '4419882')
  assert.deepEqual(result, [
    {
      licenseNumber: '4419882',
      result: 'D',
      opponentLicenseNumber: '448406',
      dayNumber: 19,
      championshipCode: '+',
      date: '21/05/2026',
      opponentName: 'MARTINEAU Lilian',
      resultPoints: -0.375,
      eventCoefficient: 0.75,
      opponentOfficialRanking: '12',
      gameId: '13432005',
    },
  ])
})

test('listValidatedGames leaves uncalculated point results unset', async () => {
  const { result } = await withResponse(
    `<liste><partie><licence>4419882</licence><vd>V</vd><date>04/10/2026</date>
      <advnompre>DURAND Bob</advnompre><pointres>-</pointres></partie></liste>`,
    (client) => client.listValidatedGames('4419882')
  )

  assert.deepEqual(result, [
    {
      licenseNumber: '4419882',
      result: 'V',
      date: '04/10/2026',
      opponentName: 'DURAND Bob',
    },
  ])
})

test('listGames maps the SPID games, validated or not', async () => {
  const { result, url } = await withResponse(
    `<liste><partie><date>27/09/2026</date><nom>MOREAU Xavier</nom><licence>447476</licence>
      <classement>1156</classement><epreuve>FED_Championnat de France par Equipes Masculin</epreuve>
      <victoire>V</victoire><forfait>0</forfait><idpartie>13748249</idpartie><coefchamp>1</coefchamp>
      </partie></liste>`,
    (client) => client.listGames('4419882')
  )

  assert.equal(url.pathname.endsWith('/xml_partie.php'), true)
  assert.equal(url.searchParams.get('numlic'), '4419882')
  assert.deepEqual(result, [
    {
      opponentName: 'MOREAU Xavier',
      victory: 'V',
      isForfeit: false,
      date: '27/09/2026',
      opponentLicenseNumber: '447476',
      opponentRanking: '1156',
      eventLabel: 'FED_Championnat de France par Equipes Masculin',
      eventCoefficient: 1,
      gameId: '13748249',
    },
  ])
})

test('listIndividualTours extracts the table of each Critérium tour', async () => {
  const { result, url } = await withResponse(
    `<liste><tour><libelle>T2 Gr1</libelle>
      <lien>epr=18367&amp;res_division=1001&amp;cx_tableau=258555</lien><date>15/11/2026</date></tour>
      <tour><libelle>T3 Gr1</libelle><lien>epr=18367&amp;res_division=1001&amp;cx_tableau=258556</lien>
      <date></date></tour></liste>`,
    (client) => client.listIndividualTours('18367', '1001')
  )

  assert.equal(url.pathname.endsWith('/xml_result_indiv.php'), true)
  assert.equal(url.searchParams.get('action'), 'poule')
  assert.deepEqual(result, [
    { label: 'T2 Gr1', tableId: '258555', date: '15/11/2026' },
    { label: 'T3 Gr1', tableId: '258556' },
  ])
})

test('listIndividualRankings reads the points of numbered players too', async () => {
  const { result, url } = await withResponse(
    `<liste><classement><rang>1</rang><nom>DUPONT</nom><clt>N748 - 2135</clt>
      <club>PARIS TT</club></classement><classement><rang>22</rang><nom>HAZART</nom>
      <clt>859</clt><club>NANTES MELLINET (LA)</club></classement></liste>`,
    (client) => client.listIndividualRankings('18367', '1001', '258555')
  )

  assert.equal(url.searchParams.get('cx_tableau'), '258555')
  assert.deepEqual(result, [
    { rank: 1, lastName: 'DUPONT', points: 2135, clubName: 'PARIS TT' },
    {
      rank: 22,
      lastName: 'HAZART',
      points: 859,
      clubName: 'NANTES MELLINET (LA)',
    },
  ])
})
