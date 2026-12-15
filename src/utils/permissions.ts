import { Platform } from 'react-native'
import {
  checkMultiple,
  checkNotifications,
  openSettings,
  PERMISSIONS,
  request,
  requestMultiple,
  requestNotifications,
} from 'react-native-permissions'

import {
  checkAndroidScreenOff,
  showPermAndroid,
  showPermOff,
} from '#/components/PermissionAsk'
import { isIos } from '#/config'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { BrekekeUtils } from '#/utils/BrekekeUtils'

const showMessagePermForCallIos = async (
  rMicro: string,
  rCam: string,
  rNotify: boolean,
) => {
  showPermOff({
    micro: rMicro !== 'granted',
    cam: rCam !== 'granted',
    notify: !rNotify,
  })
}

const checkPermForCallIos = async (
  isShowDialog = false,
  isNotifyPermNeeded = false,
) => {
  const rIos = await checkMultiple([
    PERMISSIONS.IOS.CAMERA,
    PERMISSIONS.IOS.MICROPHONE,
  ])
  let rNotify = true
  if (isNotifyPermNeeded) {
    rNotify = await isNotifications()
  }
  const rMicro = rIos[PERMISSIONS.IOS.MICROPHONE]
  const rCam = rIos[PERMISSIONS.IOS.CAMERA]
  console.log('Permission debug checkPermForCallIos ', {
    rMicro,
    rCam,
    rNotify,
    isShowDialog,
    isNotifyPermNeeded,
  })
  if (rMicro === 'granted' && rCam === 'granted' && rNotify) {
    return true
  }
  if (!isShowDialog) {
    return false
  }
  showMessagePermForCallIos(rMicro, rCam, rNotify)
  return false
}

const showMessagePermForCallAndroid = async (
  rBattery: boolean,
  rOverlay: boolean,
  rCallPhone: string,
  rReadPhone: string,
  rCam: string,
  rRecord: string,
  rBluetooth: string,
  rNotify: boolean,
  rAndroidLpc: boolean,
) => {
  showPermOff({
    battery: !rBattery,
    overlay: !rOverlay,
    lock: !rAndroidLpc,
    phone: rCallPhone !== 'granted' && rReadPhone !== 'granted',
    cam: rCam !== 'granted',
    micro: rRecord !== 'granted',
    nearby: rBluetooth !== 'granted',
    notify: !rNotify,
  })
}

const checkPermForCallAndroid = async (
  isShowDialog = false,
  isNotifyPermNeeded = false,
) => {
  if (Platform.OS !== 'android' || Platform.Version < 23) {
    return true
  }

  const rBattery = await BrekekeUtils.permCheckIgnoringBatteryOptimizations()
  const rOverlay = await BrekekeUtils.permCheckOverlay()
  const rAndroidLpc = await BrekekeUtils.permCheckAndroidLpc()

  let rNotify = true
  if (isNotifyPermNeeded) {
    rNotify = await isNotifications()
  }
  const r = await checkMultiple([
    PERMISSIONS.ANDROID.CALL_PHONE,
    PERMISSIONS.ANDROID.BLUETOOTH_CONNECT,
    PERMISSIONS.ANDROID.RECORD_AUDIO,
    PERMISSIONS.ANDROID.CAMERA,
    PERMISSIONS.ANDROID.READ_PHONE_NUMBERS,
  ])
  const rBluetooth =
    Platform.Version < 31 ? 'granted' : r[PERMISSIONS.ANDROID.BLUETOOTH_CONNECT]
  const rRecord = r[PERMISSIONS.ANDROID.RECORD_AUDIO]
  const rCam = r[PERMISSIONS.ANDROID.CAMERA]
  const rReadPhone = r[PERMISSIONS.ANDROID.READ_PHONE_NUMBERS]
  const rCallPhone = r[PERMISSIONS.ANDROID.CALL_PHONE]
  console.log('Permission debug checkPermForCallAndroid ', {
    rReadPhone,
    rCallPhone,
    rBluetooth,
    rRecord,
    rCam,
    isShowDialog,
    rNotify,
    rAndroidLpc,
  })
  //
  if (
    rBluetooth === 'granted' &&
    rRecord === 'granted' &&
    rCam === 'granted' &&
    rReadPhone === 'granted' &&
    rCallPhone === 'granted' &&
    rBattery &&
    rOverlay &&
    rAndroidLpc &&
    rNotify
  ) {
    return true
  }
  if (!isShowDialog) {
    return false
  }
  showMessagePermForCallAndroid(
    rBattery,
    rOverlay,
    rCallPhone,
    rReadPhone,
    rCam,
    rRecord,
    rBluetooth,
    rNotify,
    rAndroidLpc,
  )
  return false
}

// iOS: 'denied' means never asked; the Settings sheet fits only after a no
export const isPermRefused = async () => {
  if (!isIos) {
    return true
  }
  const r = await checkMultiple([
    PERMISSIONS.IOS.CAMERA,
    PERMISSIONS.IOS.MICROPHONE,
  ])
  return Object.values(r).includes('blocked')
}

export const checkPermForCall = async (
  isShowDialog = false,
  isNotifyPermNeeded = false,
) => {
  if (isIos) {
    return await checkPermForCallIos(isShowDialog, isNotifyPermNeeded)
  }
  return await checkPermForCallAndroid(isShowDialog, isNotifyPermNeeded)
}

const isNotifications = async () => {
  const { status: r } = await checkNotifications()
  console.log('Permission debug checkNotifications ', r)
  if (r === 'granted') {
    return true
  }
  return false
}

export const permNotifications = async () => {
  if (Platform.OS === 'android' && Platform.Version < 33) {
    return true
  }
  const { status: r } = await requestNotifications([])
  console.log('Permission debug permNotifications ', r)
  if (r === 'granted') {
    return true
  }
  return false
}

const permScreenOff = async () => {
  const r = await checkAndroidScreenOff()
  if (r.battery && r.lock && r.overlay) {
    return r
  }
  console.log('Permission debug permScreenOff', r)
  await showPermAndroid(r)
  return await checkAndroidScreenOff()
}

const permForCallAndroid = async (isNotifyPermNeeded = false) => {
  if (Platform.OS !== 'android' || Platform.Version < 23) {
    return true
  }

  const screenOff = await permScreenOff()
  const rBattery = screenOff.battery
  const rOverlay = screenOff.overlay
  const rAndroidLpc = screenOff.lock

  let rNotify = true
  if (isNotifyPermNeeded) {
    rNotify = await permNotifications()
  }

  const r = await requestMultiple([
    PERMISSIONS.ANDROID.CALL_PHONE,
    PERMISSIONS.ANDROID.BLUETOOTH_CONNECT,
    PERMISSIONS.ANDROID.RECORD_AUDIO,
    PERMISSIONS.ANDROID.CAMERA,
    PERMISSIONS.ANDROID.READ_PHONE_NUMBERS,
  ])

  const rBluetooth =
    Platform.Version < 31 ? 'granted' : r[PERMISSIONS.ANDROID.BLUETOOTH_CONNECT]
  const rRecord = r[PERMISSIONS.ANDROID.RECORD_AUDIO]
  const rCam = r[PERMISSIONS.ANDROID.CAMERA]
  const rReadPhone = r[PERMISSIONS.ANDROID.READ_PHONE_NUMBERS]
  const rCallPhone = r[PERMISSIONS.ANDROID.CALL_PHONE]
  console.log('Permission debug permForCallAndroid', {
    rRecord,
    rCam,
    rReadPhone,
    rCallPhone,
    rBluetooth,
    rBattery,
    rOverlay,
    rNotify,
    rAndroidLpc,
  })
  if (
    rBluetooth === 'granted' &&
    rRecord === 'granted' &&
    rCam === 'granted' &&
    rReadPhone === 'granted' &&
    rCallPhone === 'granted' &&
    rBattery &&
    rOverlay &&
    rAndroidLpc &&
    rNotify
  ) {
    return true
  }

  if (!rBattery || !rOverlay || !rAndroidLpc) {
    return false
  }

  showMessagePermForCallAndroid(
    rBattery,
    rOverlay,
    rCallPhone,
    rReadPhone,
    rCam,
    rRecord,
    rBluetooth,
    rNotify,
    rAndroidLpc,
  )

  return false
}

const permForCallIos = async (isNotifyPermNeeded = false) => {
  let rNotify = true
  if (isNotifyPermNeeded) {
    rNotify = await permNotifications()
  }
  const rMicro = await request(PERMISSIONS.IOS.MICROPHONE)
  const rCam = await request(PERMISSIONS.IOS.CAMERA)
  console.log('Permission debug permForCallIos ', { rMicro, rCam, rNotify })
  if (rMicro === 'granted' && rCam === 'granted' && rNotify) {
    return true
  }
  // requestNotifications always return 'denied' on ios. So, we will use checkPermForCallIos to make sure it's 'granted' or not.
  // https://forums.developer.apple.com/forums/thread/725619
  checkPermForCallIos(true, isNotifyPermNeeded)
  // showMessagePermForCallIos(rMicro, rCam, rNotify)
  return false
}

export const permForCall = async (isNotifyPermNeeded = false) => {
  if (isIos) {
    return await permForCallIos(isNotifyPermNeeded)
  }
  return await permForCallAndroid(isNotifyPermNeeded)
}

export const permForCallLog = async () => {
  const r = await requestMultiple([
    PERMISSIONS.ANDROID.WRITE_CALL_LOG,
    PERMISSIONS.ANDROID.PROCESS_OUTGOING_CALLS,
  ])
  const writeCallLog = r[PERMISSIONS.ANDROID.WRITE_CALL_LOG]
  const processOutgoingCall = r[PERMISSIONS.ANDROID.PROCESS_OUTGOING_CALLS]
  if (writeCallLog === 'granted' && processOutgoingCall === 'granted') {
    return true
  }
  if (writeCallLog !== 'blocked' && processOutgoingCall !== 'blocked') {
    return false
  }
  RnAlert.prompt({
    title: intl`Turn these on in Settings`,
    message: intl`Please provide the required permissions from settings`,
    onConfirm: openSettings,
    confirmText: intl`Open Settings`,
    dismissText: intl`Cancel`,
  })
  return false
}
