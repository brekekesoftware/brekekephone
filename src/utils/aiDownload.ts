// react-native-fs on iOS does not settle the promise of a download that loses the
// network inside a file: with resume data it only calls `resumable`. Reject there,
// so a drop ends in the normal retry and failed path.
export const rejectOnDrop = <O extends object, R>(
  start: (o: O & { resumable(): void }) => {
    jobId: number
    promise: Promise<R>
  },
  options: O,
) => {
  let jobId = 0
  const promise = new Promise<R>((resolve, reject) => {
    const job = start({
      ...options,
      resumable: () => reject(new Error('download dropped')),
    })
    jobId = job.jobId
    job.promise.then(resolve, reject)
  })
  return { jobId, promise }
}

// the address after the redirects. React Native on Android gives fetch no timeout at
// all, so a dead network here would show 'downloading' for ever
export const headUrl = async (url: string, ms = 15000, f = fetch) => {
  const c = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      c.abort()
      reject(new Error('HEAD timeout'))
    }, ms)
  })
  try {
    const r = await Promise.race([
      f(url, { method: 'HEAD', signal: c.signal }),
      late,
    ])
    return r.url
  } finally {
    clearTimeout(timer)
  }
}
