// a webchat leave needs rejoinable so the reply says if the conference closes; a normal group must not be re-invited
export const leaveRejoinable = (isWebchat: boolean) => isWebchat

export const shouldNotifyGroupInvite = (o: {
  appState: string
  inviter: string
  self: string
  known: boolean
}) => o.appState !== 'active' && !o.known && !!o.inviter && o.inviter !== o.self

export const pickChatName = (o: {
  phonebook?: string
  pbx?: string
  uc?: string
  id: string
}) => o.phonebook || o.pbx || o.uc || o.id
