// The emoji panel under the chat message box, like design-boards chat-emoji:
// search on top, 8 tab icons (Recent, Smileys & people, Animals, Food,
// Activities, Travel, Objects, Symbols), the tab name, then 8 emoji per row.
// Data: emoji-datasource (emoji.json rows). Flags have no tab on the board:
// they sit at the end of Symbols, and search finds them too.
export type EmojiRow = {
  unified: string
  short_names?: string[]
  category: string
  sort_order: number
  obsoleted_by?: string
}
export type EmojiTab = {
  key: string
  title: string
  cats: string[]
}

export const emojiTabs: EmojiTab[] = [
  { key: 'recent', title: 'Recent', cats: [] },
  {
    key: 'smileys',
    title: 'Smileys & people',
    cats: ['Smileys & Emotion', 'People & Body'],
  },
  { key: 'animals', title: 'Animals & nature', cats: ['Animals & Nature'] },
  { key: 'food', title: 'Food & drink', cats: ['Food & Drink'] },
  { key: 'activities', title: 'Activities', cats: ['Activities'] },
  { key: 'travel', title: 'Travel & places', cats: ['Travel & Places'] },
  { key: 'objects', title: 'Objects', cats: ['Objects'] },
  { key: 'symbols', title: 'Symbols', cats: ['Symbols', 'Flags'] },
]
export const emojiFirstTab = 'smileys'
export const emojiColumns = 8
export const emojiRecentMax = 32

export const emojiChar = (unified: string) =>
  String.fromCodePoint(...unified.split('-').map(u => parseInt(u, 16)))

export type EmojiIndex = {
  byTab: Record<string, string[]>
  all: { char: string; names: string[] }[]
}

export const buildEmojiIndex = (rows: EmojiRow[]): EmojiIndex => {
  const ok = rows
    .filter(r => !r.obsoleted_by && r.category !== 'Component')
    .sort((a, b) => a.sort_order - b.sort_order)
  const byTab: Record<string, string[]> = {}
  for (const t of emojiTabs) {
    // a tab's categories keep the tab order (Symbols before Flags)
    byTab[t.key] = t.cats.flatMap(c =>
      ok.filter(r => r.category === c).map(r => emojiChar(r.unified)),
    )
  }
  const all = ok.map(r => ({
    char: emojiChar(r.unified),
    names: (r.short_names || []).map(n => n.toLowerCase()),
  }))
  return { byTab, all }
}

// 'thumbs up' finds +1 / thumbsup; words are short names (thumbsup, heart_eyes)
export const searchEmoji = (index: EmojiIndex, q: string) => {
  const k = q.trim().toLowerCase().replace(/\s+/g, '_')
  if (!k) {
    return []
  }
  const flat = k.replace(/_/g, '')
  return index.all
    .filter(e =>
      e.names.some(n => n.includes(k) || n.replace(/_/g, '').includes(flat)),
    )
    .map(e => e.char)
}

export const pushRecent = (list: string[], ch: string, max = emojiRecentMax) =>
  [ch, ...list.filter(x => x !== ch)].slice(0, max)
