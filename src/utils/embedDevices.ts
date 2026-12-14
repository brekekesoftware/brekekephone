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

// only pin 'default' at init, else leave '' so the browser picks (Firefox/Safari have no 'default')
export const preferredInputDeviceId = (devices: { deviceId: string }[]) =>
  devices.some(d => d.deviceId === 'default') ? 'default' : ''

// reset a chosen input id to '' once its device is gone, else getUserMedia throws OverconstrainedError
export const keepPresentDeviceId = (
  id: string,
  devices: { deviceId: string }[],
) => (id && devices.some(d => d.deviceId === id) ? id : '')
