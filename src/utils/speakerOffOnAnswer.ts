type CallState = {
  incoming: boolean
  answered: boolean
  sessionStatus?: string
  callkeepUuid?: string
}

// a newly answered incoming call starts with the speaker off, not the one of the call before (#753)
// tied to the SIP connect, not to `answered`: Call.answer() sets answered before the update arrives
export const speakerOffOnAnswer = (o: {
  isAndroid: boolean
  call: CallState
  update: Partial<CallState>
  speakerOn: boolean
  otherAnswered: boolean
}) =>
  o.call.sessionStatus !== 'connected' &&
  o.update.sessionStatus === 'connected' &&
  o.isAndroid &&
  o.call.incoming &&
  o.speakerOn &&
  !!o.call.callkeepUuid &&
  o.otherAnswered
