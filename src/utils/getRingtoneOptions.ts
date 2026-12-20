import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import {
  BrekekeUtils,
  defaultRingtone,
  staticRingtoneMap,
  systemRingtone,
} from '#/utils/BrekekeUtils'

export type RingtoneOption = {
  key: string
  label: string
}

export const getRingtoneOptions = async (): Promise<RingtoneOption[]> => {
  const arr = await BrekekeUtils.getRingtoneOptions()
  return handleRingtoneOptions(arr)
}

export const handleRingtoneOptions = (options: string[]): RingtoneOption[] => [
  {
    key: defaultRingtone,
    label: intl`Use default`,
  },
  {
    key: systemRingtone,
    label: intl`System ringtone`,
  },
  // the iOS side keeps added mp3s in a dictionary, so their order changed on each open
  // (iPhone 12-20): built-in tones first, then added mp3s A-Z
  ...[
    ...options.filter(r => staticRingtoneMap[r]),
    ...options
      .filter(r => !staticRingtoneMap[r])
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
  ].map(r => ({
    key: r,
    label: staticRingtoneMap[r]?.() || r,
  })),
]

export const handleRingtoneOptionsInSetting = async (): Promise<{
  ro: RingtoneOption[]
  r: string
}> => {
  const r = await BrekekeUtils.getRingtoneOptions()
  if (!r || !r.length) {
    return {
      ro: handleRingtoneOptions(r),
      r: getCurrentRingtone(),
    }
  }
  const rp = Object.keys(ctx.account.ringtonePicker)
  const s = new Set(r)
  let hasChange = false
  const ca = ctx.auth.getCurrentAccount()
  rp.forEach(v => {
    if (!s.has(v)) {
      delete ctx.account.ringtonePicker[v]
      if (ca && ca.ringtone === v) {
        ca.ringtone = defaultRingtone
      }
      hasChange = true
    }
  })
  if (hasChange) {
    ctx.account.saveAccountsToLocalStorageDebounced()
  }

  return {
    ro: handleRingtoneOptions(r),
    r: ca?.ringtone || defaultRingtone,
  }
}

export const getCurrentRingtone = (): string => {
  const ca = ctx.auth.getCurrentAccount()
  return ca?.ringtone || defaultRingtone
}
