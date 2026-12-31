// UC gives a live receiver a file transfer only with RecvText. A file sent while we were
// away is just a history record (ctype 5), yet the server still delivers it as long as the
// sender waits for an answer. This reads such a record; undefined means leave it as text.
export const lateFileRecord = (
  log: {
    ctype: number
    content: string
    tstamp: number
    sender?: { user_id?: string; tenant?: string }
  },
  buddy: string,
  now: number,
  // how long the sender waits for an answer, by file name
  senderWaits: (name: string) => number,
): { id: string; name: string; size: number; tenant: string } | undefined => {
  if (log.ctype !== 5 || log.sender?.user_id !== buddy) {
    return
  }
  let o: {
    file_id?: unknown
    name?: unknown
    size?: unknown
    target?: { tenant?: string }
  }
  try {
    o = JSON.parse(log.content)
  } catch {
    return
  }
  const { file_id, name, size } = o || {}
  if (typeof file_id !== 'string' || !file_id || typeof name !== 'string') {
    return
  }
  if (!(now - log.tstamp < senderWaits(name))) {
    return
  }
  return {
    id: file_id,
    name,
    size: Number(size) || 0,
    // both sides of a buddy chat are in one tenant
    tenant: log.sender.tenant || o.target?.tenant || '',
  }
}
