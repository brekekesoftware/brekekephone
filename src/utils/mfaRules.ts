// a failed mfa/start signs the user out, except when the PBX login is being restarted
// anyway, or the PBX already answered that this account needs no MFA: a call that ends
// with the network down runs the deferred check on a dead socket
export const keepSignInOnMfaStartFailure = (
  pbxState: string,
  mfaRequired: boolean | undefined,
) => pbxState === 'stopped' || mfaRequired === false
