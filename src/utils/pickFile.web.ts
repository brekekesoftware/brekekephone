import {
  mdiCameraOutline,
  mdiFolderOpenOutline,
  mdiImageMultipleOutline,
  mdiVideoOutline,
} from '#/assets/icons'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'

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
// board chat-pick-failed: the "Couldn’t …" alert of the other chat actions, no technical line
export const onPickFileNativeError = (err: Error) => {
  ctx.chat.actionFailed(
    intlDebug`Couldn’t get the file`,
    err,
    intl`Try again, or choose another file.`,
  )
}

export const pickFile = (cb: Function) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.onchange = () => {
    cb(input.files?.[0])
  }
  input.click()
}
