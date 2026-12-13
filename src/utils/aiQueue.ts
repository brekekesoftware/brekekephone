// The model on the phone answers one run at a time: a second run while one runs fails with
//   'Context is busy' (llama.rn). On the iPhone (a55 ja-to-en) the call summary started while the
//   captions still read the last clip and was lost. Each run waits for the one before it.
export const oneAtATime = <A extends unknown[], R>(
  run: (...a: A) => Promise<R>,
) => {
  let last: Promise<unknown> = Promise.resolve()
  return (...a: A): Promise<R> => {
    const next = last.then(() => run(...a))
    last = next.catch(() => undefined)
    return next
  }
}
