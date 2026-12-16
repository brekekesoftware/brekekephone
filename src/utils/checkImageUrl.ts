import Url from 'url-parse'

export const checkImageUrl = (url: string) => {
  url = url.toLowerCase()
  const u = new Url(url)
  return (
    /\.(jpeg|jpg|gif|png)$/.test(u.pathname) ||
    // default image url from uc
    // https://dev01.brekeke.com:8443/uc/image?ACTION=DOWNLOAD&tenant=nam&user=1003&dlk=ltt3&SIZE=40
    url.includes('/image?action=download&tenant')
  )
}

// the ringing card's 40 pt circle: a photo only when the caller picture is an image;
// a web page there (a PBX picture that is a page) is squeezed and unreadable
export const bannerPhoto = (url?: string | null) =>
  url && checkImageUrl(url) ? url : undefined

// the call screen's caller picture is a web page (SmartImage shows it in a
// WebView): same rule as SmartImage's isImageUrl, turned around
export const isPagePicture = (
  url: string | undefined,
  incoming: boolean,
  phoneappli: boolean,
) => !!url && !(phoneappli && !incoming) && !checkImageUrl(url)
