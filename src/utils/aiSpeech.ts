// one caption clip's model answer -> the spoken words, '' when the clip holds no speech.
// The model may answer a clip in its mixed mode ('<|mixed_start|>Hello, accounts here.'): on the iPhone that
//   happens to real speech too, so the words stay. With no speech it describes the sound in a few words
//   ('<|mixed_start|>A buzzing sound.'): that short description is dropped. On a silent iPhone call it
//   also wrote 'A bee buzzes.' with no mixed mark: a short plain answer that starts with 'A'/'An' and
//   names a sound is a description too.
const sound =
  /\b(sound|nois|music|silen|static|hum|buzz|ring|beep|click|hiss|crackl|rustl|whir|tone|breath|cough|bee|fan|engine|machine|motor|drone|running|playing|rain|wind|traffic|applause|footstep|talking|speaking|voice|chirp|bird|whoosh|water|flow|thump|knock|bark|door|sneez|achoo)\w*/i
const tags = /<\|[a-z_]+\|>/g
// Text mode ('Respond in text.') on a noise clip: the model makes text up instead ('I'm sorry.' 20 times,
//   'The user said: ...', its own prompt back, 'The music plays.'): more words than the clip can hold,
//   one phrase 4 times in a row, or words about the task are no speech
const task = /\b(transcri\w*|the user|this audio|the audio)\b/i
const loop = /(.{2,40}?)[\s,.。、!?]*(?:\1[\s,.。、!?]*){3,}/i
// the same sentence of 6+ characters 3 times in a row (a49 ja-to-en mic side: "I'm coming. I'm coming. I'm
//   coming."); short ones ('Yes. Yes. Yes.') and repeats inside one sentence ('Thank you, thank you, thank you.') stay
const loop3 = /(?:^|[.!?。]\s*)([^.!?。]{6,40}[.!?。])\s*\1\s*\1/i
// filler only ('Uh, uh, uh, uh.' from the iPhone mic side): nothing to read or quote
const fillerOnly = (text: string) =>
  /^(?:(?:uh+|um+|er+|erm|ah+|hm+|mm+|eh)[\s,.!?…-]*)+$/i.test(text.trim())
const tooLong = (text: string, ms: number) => {
  const cjk = (text.match(/[\u3040-\u30ff\u3400-\u9fff]/g) || []).length
  const words = text
    .replace(/[\u3040-\u30ff\u3400-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length
  const secs = ms / 1000
  return words > 3 + secs * 5 || cjk > 6 + secs * 12
}

// ms: the clip length (an answer longer than the clip can hold is made up)
// A line of 2+ sentences where each one alone is a sound description ('The sound of the crowd. The sound
//   of the crowd.', a46 ja-meeting mic side) is no speech; one real sentence keeps the whole line.
export const speechText = (raw: string, ms = 0): string => {
  const parts = raw
    .replace(tags, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter(p => p.trim())
  if (parts.length > 1 && parts.every(p => oneLine(p, 0) === '')) {
    return ''
  }
  return oneLine(raw, ms)
}

const oneLine = (raw: string, ms: number) => {
  const text = raw.replace(tags, ' ').replace(/\s+/g, ' ').trim()
  const words = text.split(' ').length
  if (
    task.test(text) ||
    loop.test(text) ||
    loop3.test(text) ||
    fillerOnly(text) ||
    (ms && tooLong(text, ms))
  ) {
    return ''
  }
  if (!raw.includes('<|mixed_start|>')) {
    // iPhone mic side: 'A person is talking.', 'The water is flowing.', 'Whoosh.', 'Achoo!',
    //   call audio: 'The sound of a heartbeat.'
    const description =
      (words <= 5 && /^an? /i.test(text)) ||
      // 'People are talking.' (iPhone a40 en-noisy, mic side)
      //   'People are talking in the background.' (a40 ja-to-en, quoted in the summary)
      ((words <= 4 || (words <= 7 && /\bin the background\W*$/i.test(text))) &&
        /^(people|someone|somebody|a crowd)\b/i.test(text)) ||
      (words <= 7 && /^(the )?(sound|noise)s? of /i.test(text)) ||
      // 'The sound is a hi-hat.' (silence call 23:48, their side); 'The sound is a problem.' stays
      (words <= 5 &&
        /^the (sound|noise) is an? (?!(problem|bit|little|lot|issue)\b)/i.test(
          text,
        )) ||
      (words <= 4 && /^the /i.test(text)) ||
      words <= 1
    // 'A horn blares.', 'A clock ticking.' (a46 silence call): 3 words, a thing and what it does
    const thingDoes =
      words === 3 &&
      /^an? (?!(few|lot|couple|bit|little|new|good|great|nice)\b)[a-z]+ [a-z]+(ing|s)\W*$/i.test(
        text,
      )
    // 'A door is opening and closing.' (a50 ja-to-en mic side): the thing or what it does is a sound
    const m =
      words <= 7 && text.match(/^an? ([a-z-]+) (?:is|are) ([a-z]+ing)\b/i)
    const thingIsDoing = !!m && sound.test(`${m[1]} ${m[2]}`)
    // 'Water flowing.', 'Water is flowing.' (a53 ja-meeting mic side): no article, a sound thing doing
    const bare =
      words <= 3 && text.match(/^([a-z]+) (?:is |are )?([a-z]+ing)\W*$/i)
    const bareDoing = !!bare && sound.test(`${bare[1]} ${bare[2]}`)
    // 'The wind is blowing, the trees are blowing, the autumn wind is blowing.' (a51 ja-to-en mic side):
    //   2+ parts that each say 'the <thing> is <doing>', with a sound word; 'A machine is running and a dog
    //   is barking.' (a54 ja-meeting mic side): parts joined by 'and'
    const scene = text.split(/[,.;]\s*|\s+and\s+/).filter(Boolean)
    const sceneOnly =
      scene.length > 1 &&
      scene.every(p =>
        /^(?:an?|the) [a-z ]{1,25}? (?:is|are) [a-z]+ing$/i.test(p),
      ) &&
      sound.test(text)
    return thingDoes ||
      thingIsDoing ||
      bareDoing ||
      sceneOnly ||
      (description && sound.test(text))
      ? ''
      : text
  }
  return words <= 6 && sound.test(text) ? '' : text
}
