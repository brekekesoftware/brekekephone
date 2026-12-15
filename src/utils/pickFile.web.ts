import {
  mdiCamera,
  mdiFolder,
  mdiImageMultiple,
  mdiVideo,
} from '#/assets/icons'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'

// need to declare native intl here
// so it will get bundled when build intl via web
export const pickFileNativeOptions = () => [
  {
    key: 0,
    label: intl`Take a photo`,
    icon: mdiCamera,
  },
  {
    key: 1,
    label: intl`Record a video`,
    icon: mdiVideo,
  },
  {
    key: 2,
    label: intl`Photo library`,
    icon: mdiImageMultiple,
  },
  {
    key: 3,
    label: intl`Files`,
    icon: mdiFolder,
  },
]
export const onPickFileNativeError = (err: Error) => {
  RnAlert.error({
    message: intlDebug`Failed to pick file from system`,
    err,
  })
}

export const pickFile = (cb: Function) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.onchange = () => {
    cb(input.files?.[0])
  }
  input.click()
}
