import Url from 'url-parse'

// the site name of a caller's web page picture (the page card head, board call-page-failed)
export const pageHost = (uri: string) => {
  try {
    return new Url(uri).hostname
  } catch {
    return ''
  }
}
