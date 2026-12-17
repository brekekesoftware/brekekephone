// 'photo' (card scan) needs room for a big picture; everything else (call audio, text) loads light.
// iPhone 13 mini (4 GB): loaded for big pictures during a captions call, memory went critical, iOS killed
//   the Metal compiler and the next new GPU kernel crashed the app (signal 11)
export type AiLoadFor = 'photo' | 'text'
export const aiLoadFor = (messages: unknown[]): AiLoadFor =>
  JSON.stringify(messages).includes('"image_url"') ? 'photo' : 'text'
export const aiLoadOpts = (f: AiLoadFor) => ({
  // the photo/audio part reserves GPU memory for its biggest picture: 1472 px = 372 MB
  image: f === 'photo' ? {} : { image_min_tokens: 16, image_max_tokens: 64 },
  // smaller steps through a long prompt: less GPU work memory, a bit slower
  n_batch: f === 'photo' ? 2048 : 256,
  n_ubatch: f === 'photo' ? 512 : 256,
})
