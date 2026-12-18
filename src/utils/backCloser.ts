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

// Settings sub-pages open as root pages (one page on the stack), so Back has no page to pop.
// A page with a back arrow lends it here; Back (callkeep.ts) runs it after the stack pop, before leaving the app.
const pageBacks: (() => void)[] = []

export const addPageBack = (back: () => void) => {
  pageBacks.push(back)
  return () => {
    const i = pageBacks.lastIndexOf(back)
    if (i >= 0) {
      pageBacks.splice(i, 1)
    }
  }
}

export const runPageBack = () => {
  const back = pageBacks[pageBacks.length - 1]
  if (!back) {
    return false
  }
  back()
  return true
}
