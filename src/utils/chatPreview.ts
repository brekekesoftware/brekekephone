// chat list row (design chat-list): the last message shows whatever it is,
// a text, a call ("Outgoing call · 2:05") or a file ("Photo" for a picture).
// Other UC messages (JSON with no text, call or file) are not shown.
type Msg = { text?: string; type?: number; ctype?: number }

export type PreviewKind = 'text' | 'call' | 'photo' | 'video' | 'file'

export const previewKind = (c: Msg): PreviewKind | null => {
  const t = c.text || ''
  if (!t) {
    return null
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
    return /\.(jpe?g|png|gif|heic|heif|webp)$/i.test(o.name)
      ? 'photo'
      : /\.(mp4|mov|m4v|3gp|webm)$/i.test(o.name)
        ? 'video'
        : 'file'
  }
  return null
}

export const lastPreviewMessage = <T extends Msg>(arr?: T[]): T | undefined =>
  [...(arr || [])].reverse().find(c => previewKind(c))
