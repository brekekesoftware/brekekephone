// The AI features a phone has. Captions and the call summary need the call audio,
//   which only the iPhone app has. Reading a business card with less memory than
//   this closes the whole app on Android: a 3 GB phone reports 2.7 GB, a 4 GB
//   phone 3.5 to 3.9 GB.
export type AiUse = 'captions' | 'summary' | 'card' | 'reply'

export const aiCardMinBytes = 3.2e9

export const aiUsesOf = (isAndroid: boolean, memoryBytes: number): AiUse[] => {
  if (!isAndroid) {
    return ['captions', 'summary', 'card', 'reply']
  }
  return memoryBytes >= aiCardMinBytes ? ['card', 'reply'] : ['reply']
}
