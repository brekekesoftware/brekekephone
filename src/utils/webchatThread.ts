// design-boards chat-webchat-thread / -ended: a web chat opens on the group chat
// page, but shows the visitor like the Webchat list row (WebchatItem.tsx): the
// visitor's name (no ' - Webchat' suffix, uc.ts adds it to the group name), a
// globe face, no call buttons (the guest's web page has no phone: a call only
// put the agent alone in conference room uc<conf id>), and once the chat is
// closed (conf_status 0) no message box.
export type WebchatConf = {
  conf_status?: number
  subject?: string
  webchatinfo?: { profinfo_formatted?: string } | object
} | null

export const webchatThread = (conf: WebchatConf | undefined, groupName = '') => {
  if (!conf) {
    return { webchat: false, name: groupName, calls: true, ended: false }
  }
  const info = conf.webchatinfo as { profinfo_formatted?: string } | undefined
  const name =
    info?.profinfo_formatted ||
    conf.subject ||
    groupName.replace(/ - Webchat$/, '')
  return { webchat: true, name, calls: false, ended: conf.conf_status === 0 }
}
