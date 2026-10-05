/**
 * Inverts a set detail so it reads from the other side: `11/9` becomes `9/11`,
 * and the FFTT signed notation (`-8 9 5`) has every sign flipped.
 */
export const invertSetDetails = (setDetails: string): string =>
  setDetails
    .split(/(\s+)/)
    .map((token) => {
      const pair = /^(\d+)([/:-])(\d+)$/.exec(token)
      if (pair !== null) {
        return `${pair[3]}${pair[2]}${pair[1]}`
      }
      if (/^-\d+$/.test(token)) {
        return token.slice(1)
      }
      if (/^\d+$/.test(token)) {
        return `-${token}`
      }
      return token
    })
    .join('')

/**
 * Sets won and lost according to a set detail, read from the side it is
 * written from. The FFTT only publishes the point a game brings to the team,
 * so the sets have to be counted from the details. `null` when unreadable.
 */
export const countSets = (
  setDetails: string
): { won: number; lost: number } | null => {
  let won = 0
  let lost = 0
  for (const token of setDetails.trim().split(/\s+/)) {
    const pair = /^(\d+)[/:-](\d+)$/.exec(token)
    const signed = /^(-?)\d+$/.exec(token)
    if (pair !== null) {
      if (Number(pair[1]) > Number(pair[2])) {
        won += 1
      } else {
        lost += 1
      }
    } else if (signed !== null) {
      if (signed[1] === '-') {
        lost += 1
      } else {
        won += 1
      }
    } else {
      return null
    }
  }

  return won + lost === 0 ? null : { won, lost }
}
