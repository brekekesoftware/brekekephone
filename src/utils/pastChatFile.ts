// a UC file message is JSON {file_id, name, target, size?}; once the app no longer knows the
// transfer (after a restart) it is drawn as the design's file card (chat-files): name and size
export const pastChatFile = (
  text?: string,
): { id: string; name: string; size: number } | null => {
  if (!text?.startsWith('{')) {
    return null
  }
  try {
    const o = JSON.parse(text)
    return o?.file_id && o.name
      ? {
          id: String(o.file_id),
          name: String(o.name),
          size: Number(o.size) || 0,
        }
      : null
  } catch {
    return null
  }
}
