// one caption clip's model answer -> the spoken words, '' when the clip holds no speech.
// The model may answer a clip in its mixed mode ('<|mixed_start|>Hello, accounts here.'): on the iPhone that
//   happens to real speech too, so the words stay. With no speech it describes the sound in a few words
//   ('<|mixed_start|>A buzzing sound.'): that short description is dropped. On a silent iPhone call it
//   also wrote 'A bee buzzes.' with no mixed mark: a short plain answer that starts with 'A'/'An' and
//   names a sound is a description too.
const sound =
  /\b(sound|nois|music|silen|static|hum|buzz|ring|beep|click|hiss|crackl|rustl|whir|tone|breath|cough|bee|fan|engine|machine|motor|running|playing|rain|wind|traffic|applause|footstep)\w*/i
const tags = /<\|[a-z_]+\|>/g

export const speechText = (raw: string) => {
  const text = raw.replace(tags, ' ').replace(/\s+/g, ' ').trim()
  const words = text.split(' ').length
  if (!raw.includes('<|mixed_start|>')) {
    return words <= 5 && /^an? /i.test(text) && sound.test(text) ? '' : text
  }
  return words <= 6 && sound.test(text) ? '' : text
}
