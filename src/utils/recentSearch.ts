export const recentCallMatches = (
  c: { partyNumber: string; partyName?: string },
  q: string,
) =>
  c.partyNumber.includes(q) ||
  !!c.partyName?.toLowerCase().includes(q.toLowerCase())
