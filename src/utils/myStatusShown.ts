// What My status shows: the live UC status once UC is signed in; before that
// (or offline) the UC client reads 0 = 'Invisible', which is not the user's
// pick. Then show the last status read in this run, else the one saved with
// the account (kept across app restarts), else the live value.
export type ShownStatus = { status: string; statusText: string }

export const shownStatus = <T extends { status: string; statusText?: string }>(
  live: T,
  ucOk: boolean,
  last: ShownStatus | undefined,
  saved: ShownStatus | undefined,
): T => {
  if (ucOk) {
    return live
  }
  const keep = last || saved
  return keep ? { ...live, ...keep } : live
}
