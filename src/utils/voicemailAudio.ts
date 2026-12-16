import * as RNFS from '@dr.pogodin/react-native-fs'

import { ctx } from '#/stores/ctx'
import {
  newWindowId,
  voicemailAudioUrl,
  voicemailLoginRequest,
} from '#/utils/voicemailRows'

// P01: the sound of one voicemail or own call recording, fetched only when the user taps Play.
// The file stays in the cache folder so a replay does not download it again.
const dir = () => `${RNFS.CachesDirectoryPath}/voicemail`
const fileOf = (id: string) => `${dir()}/${id.replace(/\W/g, '')}.wav`

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onloadend = () =>
      resolve(String(fr.result || '').replace(/^data:.*base64,/, ''))
    fr.onerror = () => reject(new Error('Could not read the sound'))
    fr.readAsDataURL(blob)
  })

// a copy of a fetched sound under a name a person can read (number-date-time.wav), for Save
export const namedVoicemailCopy = async (file: string, name: string) => {
  const out = `${dir()}/named/${name.replace(/[^\w-]/g, '')}.wav`
  await RNFS.mkdir(`${dir()}/named`)
  if (await RNFS.exists(out)) {
    await RNFS.unlink(out)
  }
  await RNFS.copyFile(file, out)
  return out
}

export const getVoicemailAudioFile = async (id: string): Promise<string> => {
  const p = fileOf(id)
  if (await RNFS.exists(p)) {
    return p
  }
  const a = ctx.auth.getCurrentAccount()
  if (!a?.pbxPassword) {
    // a pwhash sign-in link gives no password: the PBX web login needs it
    throw new Error('No password for the PBX web login')
  }
  const s = {
    host: a.pbxHostname,
    port: a.pbxPort,
    tenant: a.pbxTenant,
    user: a.pbxUsername,
  }
  const wn = newWindowId()
  const login = voicemailLoginRequest(s, a.pbxPassword, wn)
  const r1 = await fetch(login.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: login.body,
    credentials: 'include',
  })
  if (!r1.ok) {
    throw new Error(`PBX web login: HTTP ${r1.status}`)
  }
  const r2 = await fetch(voicemailAudioUrl(s, id, wn), {
    credentials: 'include',
  })
  const type = r2.headers.get('content-type') || ''
  if (!r2.ok || !/audio/.test(type)) {
    throw new Error(`PBX sound: HTTP ${r2.status} ${type}`)
  }
  const b64 = await toBase64(await r2.blob())
  await RNFS.mkdir(dir())
  await RNFS.writeFile(p, b64, 'base64')
  return p
}

export const deleteVoicemailAudioFile = async (id: string) => {
  const p = fileOf(id)
  if (await RNFS.exists(p)) {
    await RNFS.unlink(p)
  }
}
