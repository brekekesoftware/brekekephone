import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { getAudioVideoPermission } from '#/utils/getAudioVideoPermission'

let alreadyPrompted = false
export const webPromptPermission = () => {
  if (alreadyPrompted) {
    return
  }
  alreadyPrompted = true
  RnAlert.prompt({
    title: intl`Allow microphone and camera`,
    message: intl`Calls need the microphone, video calls also the camera. Your browser asks next.`,
    confirmText: intl`Continue`,
    dismissText: false,
    onConfirm: getAudioVideoPermission,
    onDismiss: getAudioVideoPermission,
  })
}
