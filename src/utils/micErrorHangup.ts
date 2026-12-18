// a mic error on a connected call (e.g. embed mic switch failed) keeps the call: the old stream still works;
// answered is set before SIP connects, so a mic error while answering still hangs up
export const shouldHangupOnMicError = (
  sessionId: string,
  calls: { id: string; answered: boolean; sessionStatus: string }[],
) => calls.find(c => c.id === sessionId)?.sessionStatus !== 'connected'
