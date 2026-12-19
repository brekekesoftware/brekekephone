// Board contacts-pb-unnamed: an entry with no name shows a grey 'No name'.
// The PBX phonebook library (phonebook.js toDisplayName) falls back to the
// entry's number when it has no name, so display_name is the number itself
// and the row read '0355550192 / 0355550192'. Treat that as no name.
const NAME_KEYS = [
  '$nickname',
  'Prefix',
  '$firstname',
  'Middle name',
  '$lastname',
  'Suffix',
  '$company',
]
const NUMBER_LIKE = /^[\d\s\-+().*#]+$/

export const pbName = (
  displayName?: string,
  info?: { [k: string]: unknown },
): string => {
  const n = (displayName || '').trim()
  if (!n || !NUMBER_LIKE.test(n)) {
    return n
  }
  // a real name part made of digits (nickname '110') stays a name
  if (info && NAME_KEYS.some(k => String(info[k] ?? '').trim())) {
    return n
  }
  return ''
}
