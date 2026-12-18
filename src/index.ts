import '#/utils/captureConsoleOutput'
import '#/embed/polyfill'
import '#/polyfill'
import '#/polyfill/mobx-configure'
import '#/brekekejs/pal'
// Brekeke WebrtcClient from sc01 us/utils/webrtcclient (vendor/ tarball); sets window.Brekeke.WebrtcClient
import 'brekeke-webrtcclient'
import '#/brekekejs/phonebook'
import '#/brekekejs/webnotification'
import '#/stores/ctx-imports'

import { AppRegistry } from 'react-native'

import App from '#/components/App'
import { exposeEmbedApi } from '#/embed/exposeEmbedApi'
import { logBootInfo } from '#/utils/logBootInfo'
import { registerValidatorLabels } from '#/utils/validator'

logBootInfo()
registerValidatorLabels()
AppRegistry.registerComponent('BrekekePhone', () => App)

const runApp = (rootTag: HTMLElement) =>
  AppRegistry.runApplication('BrekekePhone', { rootTag })
exposeEmbedApi(runApp)

if (window._BrekekePhoneWebRoot) {
  runApp(window._BrekekePhoneWebRoot)
}
