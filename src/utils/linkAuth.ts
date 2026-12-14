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
    // an old password kept beside the link hash makes the form treat the same password typed again as unchanged
    a.pbxPassword = ''
    a.pbxPasswordHash = pwhash
  }
  return linkPasswordChanged
}

// the Update Account form: a typed password replaces a stored pwhash
export const accountToSave = <
  T extends { pbxPassword: string; pbxPasswordHash?: string },
>(
  a: T,
  storedPassword: string,
) => {
  const typed = !!a.pbxPassword && a.pbxPassword !== storedPassword
  return typed && a.pbxPasswordHash ? { ...a, pbxPasswordHash: '' } : a
}
