import * as RNFS from '@dr.pogodin/react-native-fs'
import { keepLocalCopy, pick, types } from '@react-native-documents/picker'
import type { ReactVideoSource } from 'react-native-video'

import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import {
  BrekekeUtils,
  defaultRingtone,
  staticRingtones,
  systemRingtone,
} from '#/utils/BrekekeUtils'
import type { RingtoneOption } from '#/utils/getRingtoneOptions'
import { getRingtoneOptions } from '#/utils/getRingtoneOptions'

const MAX_ACCEPTABLE_SIZE = 1024 * 1024 // 1MB

// every toast here passes 3rd arg true: it is about a local file, not the network, so it
// must show also under the 'PBX not reached' / offline banner (toastStore.show drops others)

export const pickRingtone = async () => {
  try {
    const res = await pick({
      mode: 'import',
      type: [types.audio],
      allowMultiSelection: false,
    })
    const { error, uri, size, name } = res[0]
    if (error || !name) {
      ctx.toast.warning(intl`This file cannot be selected`, 2000, true)
      return false
    }

    if (!name.endsWith('.mp3')) {
      ctx.toast.warning(intl`Only mp3 format supported`, 2000, true)
      return false
    }

    if ((size ?? 0) > MAX_ACCEPTABLE_SIZE) {
      ctx.toast.warning(
        intl`Only mp3 files up to 1 MB can be added`,
        2000,
        true,
      )
      return false
    }
    return {
      name,
      uri,
    }
  } catch (err) {
    console.error('ringtonePicker pickRingtone:', err)
  }
  return false
}

const saveToCache = async (f: string, uri: string) => {
  try {
    const [r] = await keepLocalCopy({
      files: [
        {
          uri,
          fileName: f,
        },
      ],
      destination: 'documentDirectory',
      folderName: 'Ringtones',
    })
    console.log('[RingtonePicker] keepLocalCopy result:', r)
    if (r.status === 'success') {
      ctx.account.ringtonePicker[getFilenameWithoutExtension(f)] = true
      await ctx.account.saveAccountsToLocalStorageWithoutDebounced()
      // board account-ringtone-error note: a good file just shows as a new row, no toast
      return true
    }
    if (r.status === 'error' && r.copyError.includes('already exists')) {
      return 'ALREADY_EXISTS'
    }
  } catch (err) {
    console.error('ringtonePicker saveToCache:', err)
  }
  return false
}

const getFilenameWithoutExtension = (n: string) => {
  const l = n.lastIndexOf('.')
  return l != -1 ? n.substring(0, l) : n
}

const validateRingtoneFile = (f: string, ro: RingtoneOption[]) =>
  ro.findIndex(r => r.key === f) !== -1

const removeRingtoneFile = async (f: string) => {
  const path = `${RNFS.DocumentDirectoryPath}/Ringtones/${f}`
  try {
    const exists = await RNFS.exists(path)
    if (!exists) {
      console.error('ringtonePicker removeRingtoneFile path not found:', path)
      return
    }
    await RNFS.unlink(path)
    return true
  } catch (err) {
    console.error('ringtonePicker removeRingtoneFile:', err)
  }
  return
}

const promptReplaceRingtone = async (
  callback: () => Promise<void>,
  name: string,
) => {
  // board settings-ringtone-replace: the sheet names the file; primary Replace, Cancel
  RnAlert.prompt({
    title: intl`Replace ${name}?`,
    message: intl`A ringtone with this name is already in the list. The new file takes its place.`,
    onConfirm: async () => {
      const removed = await removeRingtoneFile(name)
      if (removed) {
        await callback()
      }
    },
    confirmText: intl`Replace`,
    dismissText: intl`Cancel`,
  })
}

export const handleUploadRingtone = async (
  ringtoneOptions: RingtoneOption[],
  updateRingtoneOptions: (
    options: RingtoneOption[],
    added: string,
  ) => Promise<void> | void,
) => {
  const picked = await pickRingtone()
  if (!picked) {
    return
  }
  const { name, uri } = picked
  const saveAndRefresh = async () => {
    const saved = await saveToCache(name, uri)
    // board account-ringtone-save-failed: say what to do; the picker stays
    if (!saved) {
      ctx.toast.warning(
        intl`Couldn’t add the ringtone. Check the free space on this phone, then try again.`,
        4000,
        true,
      )
      return
    }
    if (saved === 'ALREADY_EXISTS') {
      ctx.toast.warning(
        intl`This file already exists in the ringtone list`,
        2000,
        true,
      )
      return
    }
    const options = await getRingtoneOptions()
    const k = getFilenameWithoutExtension(name)
    await updateRingtoneOptions(
      options,
      options.find(o => o.key === k)?.key || '',
    )
  }
  const isDuplicated = validateRingtoneFile(
    getFilenameWithoutExtension(name),
    ringtoneOptions,
  )
  if (isDuplicated) {
    await promptReplaceRingtone(saveAndRefresh, name)
    return
  }

  await saveAndRefresh()
}

export const validateRingtone = async (value: string, ca?: Account) => {
  const { pbxUsername, pbxTenant, pbxHostname, pbxPort, pbxRingtone } = ca || {}
  let r = ''
  if (value === systemRingtone) {
    return r
  } else if (value === defaultRingtone) {
    const hasCustomRingtone =
      pbxRingtone != null && pbxRingtone !== defaultRingtone

    r = hasCustomRingtone ? pbxRingtone : staticRingtones[0]
  } else if (value === staticRingtones[0]) {
    r = value
  } else {
    r = await BrekekeUtils.validateRingtone(
      value,
      pbxUsername ?? '',
      pbxTenant ?? '',
      pbxHostname ?? '',
      pbxPort ?? '',
    )
  }
  return r || staticRingtones[0]
}

export const saveRingtoneSelection = async (
  value: string,
  callback?: () => void,
  ca?: Account,
) => {
  if (!ca) {
    ctx.toast.warning(
      intl`Unable to change ringtone. Please try again later`,
      2000,
      true,
    )
    return
  }
  ca.ringtone = value
  callback?.()
  await ctx.account.saveAccountsToLocalStorageDebounced()
}

export const isSameSource = (a: ReactVideoSource, b?: ReactVideoSource) => {
  if (!b) {
    return false
  }

  if (typeof a === 'number' && typeof b === 'number') {
    return a === b
  }

  if (typeof a === 'object' && typeof b === 'object') {
    return a.uri === b.uri
  }

  return false
}
