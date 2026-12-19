import { observable, runInAction } from 'mobx'

// The UC server gives every user a photo url; a user with no photo is sent on
// to /uc/img/noimage.png (a grey person). The design shows initials (or a
// person icon for a bare number) there, so a row asks once where the url ends.
// Until the answer comes the row shows initials; a failed check (e.g. the
// browser blocks the cross-site read) keeps the photo as before.
const known = observable.map<string, boolean>()
const asked = new Set<string>()

export const isNoImageUrl = (url: string) => /\/noimage\.png(\?|$)/i.test(url)

export const realAvatar = (url?: string | null) => {
  if (!url || isNoImageUrl(url)) {
    return undefined
  }
  if (!/\/uc\/image\?/i.test(url)) {
    return url
  }
  if (!asked.has(url)) {
    asked.add(url)
    fetch(url)
      .then(r => !isNoImageUrl(r.url || url))
      .catch(() => true)
      .then(real => runInAction(() => known.set(url, real)))
  }
  return known.get(url) ? url : undefined
}

// true while the check of a UC photo url is still out. The call page keeps the
// face's room (a light disc) meanwhile, so the name does not jump down when the
// photo comes (iPhone: ring-out had no face, then it pushed the name
// ~1 s after answer).
export const avatarPending = (url?: string | null) =>
  !!url &&
  !isNoImageUrl(url) &&
  /\/uc\/image\?/i.test(url) &&
  realAvatar(url) === undefined &&
  !known.has(url)
