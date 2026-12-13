// one caption clip's model answer -> the spoken words, '' when the clip holds no speech.
// The model may answer a clip in its mixed mode ('<|mixed_start|>Hello, accounts here.'): on the iPhone that
//   happens to real speech too, so the words stay. With no speech it describes the sound in a few words
//   ('<|mixed_start|>A buzzing sound.'): that short description is dropped.
const sound =
  /\b(sound|sounds|noise|noises|music|silence|static|humming|buzzing|ringing|beeping|running|playing|rain|wind|traffic|applause|footsteps)\b/i
const tags = /<\|[a-z_]+\|>/g

export const speechText = (raw: string) => {
  const text = raw.replace(tags, ' ').replace(/\s+/g, ' ').trim()
  if (!raw.includes('<|mixed_start|>')) {
    return text
  }
  const words = text.split(' ').length
  return words <= 6 && sound.test(text) ? '' : text
}
