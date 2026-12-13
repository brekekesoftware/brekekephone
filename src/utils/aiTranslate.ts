// one caption line's translation from the model -> the line to show, '' when it is no translation.
// On the iPhone (a52 ja-to-en) the model asked for Japanese gave English back ('Okay, I'll go to the
//   channel.' for 'I'm going to go to the channel.'): the captions then showed two English lines.
const jaText = /[぀-ヿ㐀-鿿]/

export const translation = (answer: string, toJa: boolean): string => {
  const t = answer.trim()
  return t && jaText.test(t) === toJa ? t : ''
}
