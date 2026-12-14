type Session = { direction?: string; isInProgress: () => boolean }

// a ringing incoming call ends with 486 so the PBX busy forward fires (JsSIP sends 480 by default)
export const hangupOptions = (s?: Session) =>
  s?.direction === 'incoming' && s.isInProgress() ? { status_code: 486 } : {}
