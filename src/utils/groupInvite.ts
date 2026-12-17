// Group chat invite banner (board chat-more notify: '<group>' + '<who> invited you to a group chat').
// On the iPhone a pending invite arrived with conference.from = my own id (banner read
// '1100 invited you…'), and one live invite came with no subject (no title).
// The inviter is then the creator; the title falls back to the creator's or inviter's name.
type Who = { user_id?: string; user_name?: string } | undefined
export const groupInviteInfo = (
  c: { subject?: string; from?: Who; creator?: Who },
  myId: string | undefined,
) => {
  const other = (w: Who) => (w?.user_id && w.user_id !== myId ? w : undefined)
  const by = other(c.from) || other(c.creator)
  return {
    name: c.subject || by?.user_name || '',
    inviter: by?.user_id || '',
  }
}

// Banner title: a stored group can come with no name (iPhone, 2nd banner
// had only 'Yumi Nakamura invited you…'). Then the inviter's name is the title; '' = 'Group chat'.
export const inviteBannerTitle = (
  name: string | undefined,
  inviterName: string | undefined,
) => name || inviterName || ''

// After the app restarts, the UC server replays each group invite as one from me
// (device log: from 1100 = me, join false), for a group I already
// joined (iPhone: Join/Decline again for 'Sales team', server
// had 1100 joined) and for one still pending alike. A real invite comes from someone else.
export const isInviteReplay = (c: { from?: Who }, myId: string | undefined) =>
  !!myId && c.from?.user_id === myId

// A replayed group is joined when it is a group row in my saved Chat list
// (PageChatRecents saves only joined groups); else it is still an invite.
export const replayIsJoined = (
  id: string,
  saved: { id: string; group: boolean }[] | undefined,
) => !!saved?.some(r => r.group && r.id === id)
