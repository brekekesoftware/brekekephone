// android react-native-webrtc rejects a camera getUserMedia while no react activity exists
// (killed app answered from the push: only IncomingCallActivity is up)
export const isNoActivityError = (e: unknown) => {
  const m =
    e && typeof e === 'object' && 'message' in e
      ? (e as { message?: unknown }).message
      : e
  return typeof m === 'string' && m.includes('No current Activity')
}

const maxAttempts = 20
// delay before retry number `attempt` (0 based): 1s, 2s, 4s, then every 8s; -1 when exhausted
export const noActivityRetryDelay = (attempt: number) =>
  attempt < 0 || attempt >= maxAttempts ? -1 : 1000 * 2 ** Math.min(attempt, 3)
