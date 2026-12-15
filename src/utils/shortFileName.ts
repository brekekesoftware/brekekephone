// design .fmeta "IMG_2041.jpg · 2.4 MB · sending": a long name (iOS gives library photos
// a 36-letter code name) is cut in the middle so its ending, the size and the state still show
export const shortFileName = (name?: string, max = 24): string => {
  if (!name || name.length <= max) {
    return name || ''
  }
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : ''
  const keep = max - 1 - ext.length
  const head = Math.ceil(keep / 2)
  const tail = keep - head
  const base = ext ? name.slice(0, dot) : name
  return `${base.slice(0, head)}…${base.slice(base.length - tail)}${ext}`
}
