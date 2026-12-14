// device tokens that signed in fine in this app run: a later HTTP 500 is a PBX fault, not a dead token (keyed by token, so each account has its own)
const signedInTokens = new Set<string>()

export const markDeviceTokenSignedIn = (deviceToken?: string) => {
  if (deviceToken) {
    signedInTokens.add(deviceToken)
  }
}

// after sign-out the PBX may delete the token, so a later 500 means a dead token again
export const forgetSignedInDeviceTokens = () => signedInTokens.clear()

// the PBX answers HTTP 500 to a plain password sent with a dead device_token: then the app drops the token and tries once more
export const shouldDropDeviceTokenOn500 = (p: {
  deviceToken?: string
  pwhash: boolean
  reason: string
}) =>
  !!p.deviceToken &&
  !p.pwhash &&
  /\b500\b/.test(p.reason) &&
  !signedInTokens.has(p.deviceToken)
