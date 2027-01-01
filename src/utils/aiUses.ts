// The AI features a phone has. Captions and the call summary need the call audio:
//   on Android it stays off until the Samsung test (A87). On Android with less memory than this the model
//   closes the whole app, so such a phone has no AI at all and never loads it:
//   a 3 GB phone reports 2.7 GB, a 4 GB phone 3.5 to 3.9 GB.
export type AiUse = 'captions' | 'summary' | 'card' | 'reply'

export const aiMinBytes = 3.2e9

export const aiUsesOf = (isAndroid: boolean, memoryBytes: number): AiUse[] => {
  if (!isAndroid) {
    return ['captions', 'summary', 'card', 'reply']
  }
  return memoryBytes >= aiMinBytes ? ['card', 'reply'] : []
}
