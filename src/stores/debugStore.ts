import FastImage from '@d11/react-native-fast-image'
import type { ReadDirResItemT as ReadDirItem } from '@dr.pogodin/react-native-fs'
import * as RNFS from '@dr.pogodin/react-native-fs'
import { filesize } from 'filesize'
import { debounce, orderBy } from 'lodash'
import { observable } from 'mobx'
import moment from 'moment'
import { Linking } from 'react-native'
import Share from 'react-native-share'

import { RnAsyncStorage } from '#/components/Rn'
import { defaultTimeout, isAndroid, isIos, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import type { IntlDebug } from '#/stores/intl'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { jsonSafe } from '#/utils/jsonSafe'

declare global {
  interface Window {
    debugStore: DebugStore
  }
}

let store = null as any as DebugStore
const LOG_DIR = !isWeb ? `${RNFS.DocumentDirectoryPath}` : ''
const LOG_PREFIX = 'brekeke_phone_log_'

const folderStats = async (dir: string) => {
  const total = { bytes: 0, files: 0 }
  const items = await RNFS.readDir(dir).catch(() => [] as ReadDirItem[])
  for (const item of items) {
    if (item.isDirectory()) {
      const sub = await folderStats(item.path)
      total.bytes += sub.bytes
      total.files += sub.files
    } else {
      total.bytes += Number(item.size) || 0
      total.files += 1
    }
  }
  return total
}
const logCacheStats = async (label: string) => {
  if (isWeb) {
    return
  }
  const dirs = [
    RNFS.CachesDirectoryPath,
    isAndroid ? RNFS.ExternalCachesDirectoryPath : RNFS.TemporaryDirectoryPath,
  ].filter(Boolean)
  const parts = await Promise.all(
    dirs.map(async d => {
      const s = await folderStats(d)
      return `${d}: ${filesize(s.bytes)} in ${s.files} files`
    }),
  )
  console.log(`clear app cache: ${label}: ${parts.join(', ')}`)
}

const maximumBytes = 300000 // 300KB
const maxFiles = 20
export const getFilePath = (rootPath: string, file: string) =>
  `${rootPath}/${file}`

export const getTotalFilesSize = (files: ReadDirItem[]) => {
  if (!files.length) {
    return 0
  }
  let totalSize = 0
  for (const file of files) {
    totalSize += file.size
  }
  return totalSize
}
export class DebugStore {
  loading = true
  // design settings-debug-error: the page shows this in a banner with Try again
  @observable accessor failure:
    | {
        title: string
        detail: string
        onDebugPage: boolean
        retry: () => void
      }
    | undefined
  // which action failed: a plain field, MobX wraps a function kept in the observable (=== fails)
  private failureOf: unknown
  // a new start of the same action drops its old banner (Samsung 12-19: Check now said
  // 'Up to date' under a stale 'Couldn’t check for update')
  private clearFailureOf = (fn: () => unknown) => {
    if (this.failure && this.failureOf === fn) {
      this.failure = undefined
    }
  }
  private fail = (
    m: IntlDebug,
    err: Error,
    retry: () => unknown,
    onDebugPage = false,
  ) => {
    console.error(m.en, err)
    this.failureOf = retry
    this.failure = {
      title: m.label,
      detail: err?.message || String(err),
      onDebugPage,
      retry: () => {
        this.failure = undefined
        retry()
      },
    }
  }
  private timer = 0
  @observable accessor logFiles: ReadDirItem[] = []
  @observable accessor totalLogFiles = 0
  @observable accessor currentFile: ReadDirItem | undefined

  checkAndCreateFile = async (rootPath: string, fileName: string) => {
    if (!fileName) {
      return
    }
    const path = getFilePath(rootPath, fileName)
    const fileExists = await RNFS.exists(path)
    if (!fileExists) {
      // create the file with initial content
      await RNFS.writeFile(path, '', 'utf8')
      if (this.logFiles.length === maxFiles) {
        const f = this.logFiles.pop()
        if (f) {
          await RNFS.unlink(f.path)
        }
      }
    }
    const file = (await RNFS.stat(path)) as unknown as ReadDirItem
    // update the file info
    Object.assign(file, { path, name: fileName })

    this.logFiles = [file, ...this.logFiles]
    this.currentFile = file
    return file
  }
  createLogFileName = () =>
    // use moment to get the current date and time in the desired format
    LOG_PREFIX + moment().format('YYYYMMDD_HHmmss') + '.txt'

  getLogFiles = async () => {
    try {
      // check if the directory exists
      const dirExists = await RNFS.exists(LOG_DIR)
      if (!dirExists) {
        await RNFS.mkdir(LOG_DIR)
        await this.checkAndCreateFile(LOG_DIR, this.createLogFileName())
        return
      }
      // get the list of files in the directory
      const files = await RNFS.readDir(LOG_DIR)
      const sortedFiles = files.filter(
        file => file.isFile() && file.name.startsWith(LOG_PREFIX),
      )
      if (sortedFiles.length === 0) {
        await this.checkAndCreateFile(LOG_DIR, this.createLogFileName())
        return
      }
      // sort by datetime
      this.logFiles = orderBy(
        sortedFiles,
        [
          file => {
            const str = file.name.split('_')
            const date = str[3] + str[4].replace('.txt', '')
            return moment(date, 'YYYYMMDDHHmmss').unix()
          },
        ],
        ['desc'],
      )

      this.totalLogFiles = getTotalFilesSize(this.logFiles)
      this.currentFile = this.logFiles[0]
      if (
        !this.logFiles[0].name.startsWith(
          LOG_PREFIX + moment().format('YYYYMMDD'),
        )
      ) {
        await this.checkAndCreateFile(LOG_DIR, this.createLogFileName())
        return
      }
      return
    } catch (err) {
      return err
    }
  }
  // by default only error logs will be captured
  // if this flag is turned on, all logs will be captured
  // this flag will be saved to storage and we will read it again
  //    as soon as possible when app starts up
  @observable accessor captureDebugLog = false
  toggleCaptureDebugLog = () => {
    this.captureDebugLog = !this.captureDebugLog
    RnAsyncStorage.setItem('captureDebugLog', jsonSafe(this.captureDebugLog))
    BrekekeUtils.setWebviewLogEnabled(this.isCapturingWebviewLog())
  }
  @observable accessor captureWebviewLog = false
  toggleCaptureWebviewLog = () => {
    this.captureWebviewLog = !this.captureWebviewLog
    RnAsyncStorage.setItem(
      'captureWebviewLog',
      jsonSafe(this.captureWebviewLog),
    )
    BrekekeUtils.setWebviewLogEnabled(this.isCapturingWebviewLog())
  }
  isCapturingWebviewLog = () => this.captureDebugLog && this.captureWebviewLog

  getLogSizeStr = () => `${filesize(this.totalLogFiles)}`

  // use a queue to write logs to file in batch
  logQueue: string[] = []

  // the function to be called in src/utils/captureConsoleOutput.ts
  captureConsoleOutput = (lv: string, msg: string) => {
    if (lv !== 'error' && lv !== 'warn' && !this.captureDebugLog) {
      return
    }
    msg =
      moment().format('YYYY/MM/DD HH:mm:ss.SSS') +
      ` [${lv.toUpperCase().padStart(5)}] ` +
      msg.replace(/\s*:\s+log@\/.+$/, '')
    this.logQueue.push(msg)
    this.writeFileBatch()
  }
  writeFile = async () => {
    if (this.loading) {
      BackgroundTimer.setTimeout(this.writeFileBatch, defaultTimeout)
      return
    }
    this.loading = true
    await this.writeFileWithoutCatch().catch((err: Error) => {
      this.fail(
        intlDebug`Failed to write debug log to file`,
        err,
        this.writeFileBatch,
      )
    })
    this.loading = false
  }
  writeFileWithoutCatch = async () => {
    if (!this.logQueue.length) {
      return
    }
    if (!this.currentFile) {
      await this.checkAndCreateFile(LOG_DIR, this.createLogFileName())
    }
    if (!this.currentFile) {
      return
    }
    const msg = this.logQueue.join('\n')
    this.logQueue = []
    await RNFS.appendFile(this.currentFile.path, msg + '\n', 'utf8')
    const { size } = (await RNFS.stat(
      this.currentFile.path,
    )) as unknown as ReadDirItem
    this.totalLogFiles = this.totalLogFiles + (size - this.currentFile.size)
    // update logFiles
    Object.assign(this.currentFile, { size })
    this.logFiles[0] = this.currentFile
    if (this.currentFile.size > maximumBytes) {
      await this.checkAndCreateFile(LOG_DIR, this.createLogFileName())
    }
  }
  writeFileBatch = debounce(this.writeFile, defaultTimeout, { maxWait: 1000 })

  openLogFile = (file: ReadDirItem) =>
    this.openLogFileWithoutCatch(file).catch((err: Error) => {
      this.fail(intlDebug`Failed to build and open log file`, err, () =>
        this.openLogFile(file),
      )
    })
  openLogFileWithoutCatch = async (file: ReadDirItem) => {
    const isFileExists = await RNFS.exists(file.path)
    if (!isFileExists) {
      return
    }
    const title = file.name
    if (isIos) {
      Share.open({ title, url: file.path, subject: title, isNewTask: true })
      return
    }
    // a data: url of the live log file made Files fail with "File not found"
    const snapshotPath = `${RNFS.CachesDirectoryPath}/${file.name}`
    if (await RNFS.exists(snapshotPath)) {
      await RNFS.unlink(snapshotPath)
    }
    await RNFS.copyFile(file.path, snapshotPath)
    Share.open({
      title,
      url: `file://${snapshotPath}`,
      type: 'text/plain',
      subject: title,
      isNewTask: true,
    })
  }

  clearLogFiles = () => {
    RnAlert.prompt({
      title: intl`Clear logs`,
      message: intl`Do you want to clear all the log files?`,
      onConfirm: this.clearLogFilesWithoutPrompt,
      confirmText: intl`CLEAR`,
    })
  }
  clearLogFilesWithoutPrompt = () => {
    this.clearFailureOf(this.clearLogFilesWithoutPrompt)
    return this.clearLogFilesWithoutCatch().catch((err: Error) => {
      this.fail(
        intlDebug`Couldn't clear the log files`,
        err,
        this.clearLogFilesWithoutPrompt,
      )
    })
  }
  clearLogFilesWithoutCatch = () =>
    Promise.all(
      this.logFiles.map((l, i) =>
        RNFS.exists(l.path).then(e => (e ? RNFS.unlink(l.path) : undefined)),
      ),
    ).then(() => {
      this.logFiles = []
      this.totalLogFiles = 0
      this.currentFile = undefined
    })

  clearAppCache = () => {
    RnAlert.prompt({
      title: intl`Clear app cache`,
      message: intl`Do you want to clear the app cache? Avatars and images will be downloaded again. You may need to sign in again on custom pages.`,
      onConfirm: this.clearAppCacheWithoutPrompt,
      confirmText: intl`CLEAR`,
    })
  }
  clearAppCacheWithoutPrompt = () => {
    this.clearFailureOf(this.clearAppCacheWithoutPrompt)
    return logCacheStats('start, before')
      .then(() => BrekekeUtils.clearAppCache())
      .then(async ok => {
        if (!ok) {
          throw new Error('BrekekeUtils.clearAppCache returned false')
        }
        if (!isWeb) {
          // the image library owns its folders, so it must empty them itself
          await FastImage.clearMemoryCache()
          await FastImage.clearDiskCache()
        }
        await logCacheStats('done, after')
        RnAlert.prompt({
          title: intl`App cache cleared`,
          message: intl`Close the app and open it again to finish.`,
          confirmText: intl`OK`,
          dismissText: false,
        })
      })
      .catch((err: Error) => {
        console.error(`clear app cache: failed: ${err?.message}`)
        this.fail(
          intlDebug`Failed to clear the app cache`,
          err,
          this.clearAppCacheWithoutPrompt,
          true,
        )
      })
  }

  @observable accessor isCheckingForUpdate = false
  @observable accessor remoteVersion = ''
  @observable accessor remoteVersionLastCheck = 0

  checkForUpdate = () => {
    if (this.isCheckingForUpdate) {
      return
    }
    this.isCheckingForUpdate = true
    this.clearFailureOf(this.checkForUpdate)
    // board settings-debug-page-error: never answer from the phone's URL cache. Offline, iOS gave the
    // old store answer, so Check now said 'Up to date, checked a few seconds ago' (iPhone 12-19)
    const noCache: RequestInit = {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    }
    const p = isAndroid
      ? window
          .fetch(
            `https://play.google.com/store/apps/details?id=com.brekeke.phone&hl=en&t=${Date.now()}`,
            noCache,
          )
          .then(res => res.text())
          .then(
            t =>
              t.match(/\[\[\["(\d+\.\d+\.\d+(?:\.\d+)?)"\]/)?.[1].trim() ||
              t.match(/Current Version.+>([\d.]+)<\/span>/)?.[1].trim(),
          )
      : window
          .fetch(
            `https://itunes.apple.com/lookup?bundleId=com.brekeke.phone&t=${Date.now()}`,
            noCache,
          )
          .then(res => res.json())
          .then(
            (j: {
              results?: {
                version: string
              }[]
            }) => j.results?.[0].version,
          )
    p.then(v => {
      if (!v) {
        throw new Error('The returned version from app store is empty')
      }
      this.remoteVersion = v
      this.remoteVersionLastCheck = Date.now()
      this.isCheckingForUpdate = false
    })
      .then(this.saveRemoteVersionToStorage)
      .catch((err: Error) => {
        this.isCheckingForUpdate = false
        this.fail(
          intlDebug`Couldn’t check for update`,
          err,
          this.checkForUpdate,
          true,
        )
      })
  }
  saveRemoteVersionToStorage = () => {
    RnAsyncStorage.setItem(
      'remoteVersion',
      jsonSafe({
        version: this.remoteVersion,
        lastCheck: this.remoteVersionLastCheck,
      }),
    ).catch((err: Error) => {
      console.error('Failed to save app version to storage:', err)
    })
  }

  openInStore = () => {
    Linking.openURL(
      isAndroid
        ? 'https://play.google.com/store/apps/details?id=com.brekeke.phone'
        : 'itms-apps://apps.apple.com/app/id1233825750',
    )
  }
  autoCheckForUpdate = () => {
    // check for update in every day
    if (Date.now() - this.remoteVersionLastCheck > 24 * 60 * 60 * 1000) {
      this.checkForUpdate()
    }
  }

  readCaptureDebugLog = (): Promise<unknown> =>
    RnAsyncStorage.getItem('captureDebugLog')
      .then(v => v && (this.captureDebugLog = JSON.parse(v)))
      .catch((err: Error) => {
        this.fail(
          intlDebug`Couldn’t read the log settings`,
          err,
          this.readCaptureDebugLog,
          true,
        )
      })
  readCaptureWebviewLog = (): Promise<unknown> =>
    RnAsyncStorage.getItem('captureWebviewLog')
      .then(v => {
        this.captureWebviewLog = v ? JSON.parse(v) : false
      })
      .catch((err: Error) => {
        this.fail(
          intlDebug`Couldn’t read the log settings`,
          err,
          this.readCaptureWebviewLog,
          true,
        )
      })

  init = async () => {
    this.loading = true
    const promises: Promise<any>[] = []
    // get latest log file
    promises.push(
      this.getLogFiles()
        .then(async file => {})
        .catch(err => {
          this.fail(
            intlDebug`Failed to get log files from storage`,
            err,
            this.getLogFiles,
          )
        }),
    )

    // read debug log settings from storage
    promises.push(this.readCaptureDebugLog())
    // read webview log setting from storage
    promises.push(this.readCaptureWebviewLog())
    // read remote app version from storage
    promises.push(
      RnAsyncStorage.getItem('remoteVersion')
        .then(v => v && JSON.parse(v))
        .then((v: { version: string; lastCheck: number }) => {
          if (v) {
            this.remoteVersion = v.version
            this.remoteVersionLastCheck = v.lastCheck
          }
          this.autoCheckForUpdate()
        })
        .catch((err: Error) => {
          console.error('Failed to read app version from storage:', err)
        }),
    )
    //
    await Promise.all(promises)
    BrekekeUtils.setWebviewLogEnabled(this.isCapturingWebviewLog())
    this.loading = false
  }
}

if (!isWeb) {
  // assign to window to use in src/utils/captureConsoleOutput.ts
  store = window.debugStore = new DebugStore()

  // TODO: call init together with other store
  // need to determine the order of init functions and call them using await
  store.init()
}
ctx.debug = store

const getSemVer = (v?: string) => {
  const a =
    v
      ?.split(/\./g)
      .map(s => s.match(/^\d+/)?.[0])
      .map(Number) || []
  return [a[0] || 0, a[1] || 0, a[2] || 0, a[3] || 0]
}

/**
 * Compare 2 semantic versions
 * @param a new version
 * @param b current version
 * @returns a > b ? 1 : a < b ? -1 : 0
 */
export const compareSemVer = (a?: string, b?: string) => {
  const [aMajor, aMinor, aPatch, aFourth] = getSemVer(a)
  const [bMajor, bMinor, bPatch, bFourth] = getSemVer(b)
  if (bMajor !== aMajor) {
    return aMajor > bMajor ? 1 : -1
  }
  if (bMinor !== aMinor) {
    return aMinor > bMinor ? 1 : -1
  }
  if (bPatch !== aPatch) {
    return aPatch > bPatch ? 1 : -1
  }
  if (bFourth !== aFourth) {
    return aFourth > bFourth ? 1 : -1
  }
  return 0
}
