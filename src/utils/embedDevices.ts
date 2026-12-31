type TrackLike = { enabled: boolean }
type SenderLike<T> = { replaceTrack: (t: T) => Promise<void> }

// the new camera track keeps the mute state: JsSIP mute sets track.enabled=false
export const replaceVideoTrack = <T extends TrackLike>(
  senders: SenderLike<T>[],
  oldTrack: TrackLike | null | undefined,
  newTrack: T,
  muted: boolean,
) => {
  newTrack.enabled = oldTrack ? oldTrack.enabled : !muted
  return Promise.all(senders.map(s => s.replaceTrack(newTrack)))
}

// 'default' if listed, else the first device (as before B11); '' when the list is empty
export const preferredInputDeviceId = (devices: { deviceId: string }[]) =>
  devices.find(d => d.deviceId === 'default')?.deviceId ??
  devices[0]?.deviceId ??
  ''

// reset a chosen id once its device is gone; skip when ids are hidden (Firefox/Safari before permission)
export const keepPresentDeviceId = (
  id: string,
  devices: { deviceId: string }[],
) => {
  if (devices.length > 0 && devices.every(d => !d.deviceId)) {
    return id
  }
  return id && devices.some(d => d.deviceId === id) ? id : ''
}
