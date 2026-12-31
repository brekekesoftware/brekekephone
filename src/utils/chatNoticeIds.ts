// Android chat notices posted by this process, by thread,
// so opening the chat can remove them like a tap on the notice does
const byThread: { [threadId: string]: number[] } = {}

export const addChatNoticeId = (threadId: string, nativeId: number) => {
  ;(byThread[threadId] ||= []).push(nativeId)
}

export const takeChatNoticeIds = (threadId: string) => {
  const ids = byThread[threadId] || []
  delete byThread[threadId]
  return ids
}
