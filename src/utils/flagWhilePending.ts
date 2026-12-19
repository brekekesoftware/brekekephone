// Turns a flag on while a promise is still pending after `delay` ms, and off when it settles.
// Used for board app-android-default-app: the start page explains Android's 'default phone app'
// ask only while that system dialog is up; a quick answer (already default, asked before) shows nothing.
export const flagWhilePending = async <T>(
  p: Promise<T>,
  set: (on: boolean) => void,
  delay = 300,
): Promise<T> => {
  let on = false
  const t = setTimeout(() => {
    on = true
    set(true)
  }, delay)
  try {
    return await p
  } finally {
    clearTimeout(t)
    if (on) {
      set(false)
    }
  }
}
