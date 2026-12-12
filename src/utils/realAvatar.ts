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
