// Android Back closes an open panel (e.g. the chat emoji panel) before it leaves the page.
// A panel adds its closer while it is open; Back (callkeep.ts onBackPressed) runs the newest one.
const closers: (() => void)[] = []

export const addBackCloser = (close: () => void) => {
  closers.push(close)
  return () => {
    const i = closers.lastIndexOf(close)
    if (i >= 0) {
      closers.splice(i, 1)
    }
  }
}

export const runBackCloser = () => {
  const close = closers[closers.length - 1]
  if (!close) {
    return false
  }
  close()
  return true
}
