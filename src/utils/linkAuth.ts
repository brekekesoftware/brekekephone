// merges the password or pwhash of a sign-in link into an existing account
export const mergeLinkAuth = (
  a: { pbxPassword: string; pbxPasswordHash?: string },
  link: { password?: string; pwhash?: string },
) => {
  const { password, pwhash } = link
  const linkPasswordChanged =
    !!password && !pwhash && password !== a.pbxPassword
  if (password && !pwhash && a.pbxPasswordHash) {
    a.pbxPassword = password
    a.pbxPasswordHash = ''
  }
  if (!a.pbxPassword || linkPasswordChanged) {
    a.pbxPassword = password || ''
  }
  if (pwhash) {
    // a password kept beside the hash is never sent and only hides a retyped password in the form
    a.pbxPassword = ''
    a.pbxPasswordHash = pwhash
  }
  return linkPasswordChanged
}

export const linkPasswordMask = '********'

type Creds = { pbxPassword: string; pbxPasswordHash?: string }

// sign-in sends the hash whenever one is stored (api/pbx.ts login_password_md5), so the form never shows a password kept beside it
export const withLinkMask = <T extends Creds>(a?: T) =>
  a?.pbxPasswordHash ? { ...a, pbxPassword: linkPasswordMask } : a

// the Update Account form: a typed password replaces a stored hash
export const accountToSave = <T extends Creds>(a: T, updating?: Creds) => {
  if (!updating?.pbxPasswordHash) {
    return a
  }
  if (a.pbxPassword === linkPasswordMask) {
    return { ...a, pbxPassword: '' }
  }
  return a.pbxPassword ? { ...a, pbxPasswordHash: '' } : a
}
