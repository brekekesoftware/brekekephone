// The end this app makes itself when the media path is lost for good: the library's 20 s
// timer after ICE 'failed' (and JsSIP's own end when no ICE restart is possible) ends the
// call with the cause 'RTP Timeout'. A hang-up by either side has another cause.
export const isNetworkLostEnd = (e?: {
  originator?: string
  cause?: string
}): boolean => e?.originator === 'local' && e.cause === 'RTP Timeout'
