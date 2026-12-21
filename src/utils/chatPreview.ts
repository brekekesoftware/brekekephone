// chat list row (design chat-list): the last message shows whatever it is,
// a text, a call ("Outgoing call · 2:05") or a file ("Photo" for a picture).
// Other UC messages (JSON with no text, call or file) are not shown.
// A file sent or received while the app is open is { file: <id>, text: <name> } (uc.ts onFileReceived, sendFile).
type Msg = { text?: string; type?: number; ctype?: number; file?: unknown }

const kindOfName = (name: string): PreviewKind =>
  /\.(jpe?g|png|gif|heic|heif|webp)$/i.test(name)
    ? 'photo'
    : /\.(mp4|mov|m4v|3gp|webm)$/i.test(name)
      ? 'video'
      : 'file'

export type PreviewKind = 'text' | 'call' | 'photo' | 'video' | 'file'

export const previewKind = (c: Msg): PreviewKind | null => {
  const t = c.text || ''
  if (!t) {
    return null
  }
  if (c.file && !t.startsWith('{')) {
    return kindOfName(t)
  }
  if ((c.type || c.ctype) === 1 || !t.startsWith('{') || t.endsWith(' .txt')) {
    return 'text'
  }
  let o: { talklen?: unknown; file_id?: unknown; name?: unknown } | undefined
  try {
    o = JSON.parse(t)
  } catch {
    return null
  }
  if (typeof o?.talklen === 'number' || typeof o?.talklen === 'string') {
    return 'call'
  }
  if (o?.file_id && typeof o.name === 'string') {
    return kindOfName(o.name)
  }
  return null
}

export const lastPreviewMessage = <T extends Msg>(arr?: T[]): T | undefined =>
  [...(arr || [])].reverse().find(c => previewKind(c))

// group chat row (board chat-list 'Misaki: The deck is in…'): the sender's first name
// before the last message; my own messages and unknown senders get none
export const withSender = (
  text: string,
  senderName: string | undefined,
  mine: boolean,
) => {
  const first = (senderName || '').trim().split(/\s+/)[0]
  return mine || !first ? text : `${first}: ${text}`
}

// Joined groups whose Chat list row comes from loaded messages. After an app restart a
// group is joined again before its messages load: then its saved row (last line, time)
// stays (iPhone: lost 'Misaki: Great, see you then.' and showed the restart time).
export const liveGroupIds = (
  joined: string[],
  lastCreated: (id: string) => number | string | undefined,
  saved: { id: string }[] | undefined,
) => joined.filter(id => lastCreated(id) || !saved?.some(c => c.id === id))

// 1:1 thread ids for the Chat list: a group id is never a 1:1 thread, even when the group
// has an empty key in messagesByThreadId (iPhone).
export const userThreadIds = (
  threadIds: string[],
  groupIds: string[],
  saved: { id: string; group?: boolean }[] | undefined,
) =>
  threadIds.filter(
    id => !groupIds.includes(id) && !saved?.some(c => c.id === id && c.group),
  )
