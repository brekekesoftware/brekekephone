// a mic error on an answered call (e.g. embed mic switch failed) keeps the call: the old stream still works
export const shouldHangupOnMicError = (
  sessionId: string,
  calls: { id: string; answered: boolean }[],
) => !calls.find(c => c.id === sessionId)?.answered
