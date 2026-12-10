// the PBX answers HTTP 500 to a plain password sent with a dead device_token: then the app drops the token and tries once more
export const shouldDropDeviceTokenOn500 = (p: {
  deviceToken?: string
  pwhash: boolean
  reason: string
}) => !!p.deviceToken && !p.pwhash && /\b500\b/.test(p.reason)

export const markDeviceTokenSignedIn = (_deviceToken?: string) => {}
