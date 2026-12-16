import {
  mdiCameraOutline,
  mdiFolderOpenOutline,
  mdiImageMultipleOutline,
  mdiVideoOutline,
} from '#/assets/icons'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'

// need to declare native intl here
// so it will get bundled when build intl via web
export const pickFileNativeOptions = () => [
  {
    key: 0,
    label: intl`Take a photo`,
    icon: mdiCameraOutline,
  },
  {
    key: 1,
    label: intl`Record a video`,
    icon: mdiVideoOutline,
  },
  {
    key: 2,
    label: intl`Photo library`,
    icon: mdiImageMultipleOutline,
  },
  {
    key: 3,
    label: intl`Files`,
    icon: mdiFolderOpenOutline,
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
