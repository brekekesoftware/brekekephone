import * as RNFS from '@dr.pogodin/react-native-fs'

import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { safeFileName } from '#/utils/safeFileName'

export const saveBlob = (blob: Blob, name: string) => {
  const fr = new FileReader()
  fr.onload = async () => {
    const r = fr.result as string
    const b64 = r.replace(/^data:.*base64,/, '')
    const p = `${RNFS.DocumentDirectoryPath}/${safeFileName(name)}`
    try {
      await RNFS.writeFile(p, b64, 'base64')
    } catch (err) {
      console.error('saveBlob RNFS.writeFile error:', err)
    }
    if (isAndroid) {
      await saveToDownloads(b64, safeFileName(name))
    }
  }
  fr.onerror = err => {
    console.error('saveBlob onerror error:', err)
  }
  fr.readAsDataURL(blob)
}

const readChunkFile = (p: string, pos: number, data: Blob) =>
  new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onloadend = async () => {
      const r = fr.result as string
      const b64 = r.replace(/^data:.*base64,/, '')
      try {
        if (!pos) {
          await RNFS.writeFile(p, b64, 'base64')
        } else {
          await RNFS.appendFile(p, b64, 'base64')
        }
        resolve(p)
      } catch (err) {
        console.error('readChunkFile RNFS.writeFile error:', err)
        reject(err)
      }
    }
    fr.readAsDataURL(data)
  })

export const saveBlobFile = (id: string, topic_id: string, type?: string) =>
  new Promise(async (resolve, reject) => {
    try {
      type = type || 'image'
      const data: Blob = (await ctx.uc.acceptFile(id)) as Blob
      const chunkSize = 1024 * 1024 * 4 // (4 Megabyte)
      const e = type === 'image' ? 'jpeg' : 'mp4'
      const p = `${RNFS.DocumentDirectoryPath}/${id}.${e}`
      const totalChunks = Math.ceil(data.size / chunkSize)
      let pos = 1
      while (pos <= totalChunks) {
        const offset = (pos - 1) * chunkSize
        const currentChunk: Blob = data.slice(
          offset,
          pos === totalChunks ? data.size : offset + chunkSize,
        )
        await readChunkFile(p, pos - 1, currentChunk)
        pos++
      }
      resolve(p)
    } catch (err) {
      reject(err)
    }
  })

// a received file also goes to the public Download folder so the Files app shows it (csv:606)
const saveToDownloads = async (b64: string, name: string) => {
  try {
    const dot = name.lastIndexOf('.')
    const [base, ext] =
      dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
    let p = `${RNFS.DownloadDirectoryPath}/${name}`
    for (let i = 1; (await RNFS.exists(p)) && i < 100; i++) {
      p = `${RNFS.DownloadDirectoryPath}/${base} (${i})${ext}`
    }
    await RNFS.writeFile(p, b64, 'base64')
    await RNFS.scanFile(p)
  } catch (err) {
    console.error('saveBlob saveToDownloads error:', err)
  }
}
