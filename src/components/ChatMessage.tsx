import Clipboard from '@react-native-clipboard/clipboard'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { Component, useEffect, useState } from 'react'
import { Linking, PixelRatio, Platform, StyleSheet, View } from 'react-native'
import Hyperlink from 'react-native-hyperlink'
import Share from 'react-native-share'

import {
  mdiCheck,
  mdiContentCopy,
  mdiPhoneIncoming,
  mdiPhoneOutgoing,
} from '#/assets/icons'
import {
  mdiFileDocumentOutline,
  mdiShareVariantOutline,
} from '#/components/chatConfig'
import { ItemImageVideoChat } from '#/components/ItemImageVideoChat'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid, isWeb } from '#/config'
import type { ChatFile } from '#/stores/chatStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { formatBytes } from '#/utils/formatBytes'
import { formatChatContent } from '#/utils/formatChatContent'
import { formatFileType } from '#/utils/formatFileType'
import { pastChatFile } from '#/utils/pastChatFile'
import { localChatFile } from '#/utils/saveBlob'

// design .msg: a bubble up to 80% wide, theirs on the left in grey, mine on the right in the accent tint
const getBubbleCss = themed(t =>
  StyleSheet.create({
    Row: { marginTop: 8, maxWidth: '80%', alignSelf: 'flex-start' },
    Row__me: { alignSelf: 'flex-end' },
    Row__file: { width: '80%' },
    Bubble: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: t.radiusLg,
      backgroundColor: t.surface,
    },
    Bubble__me: { backgroundColor: t.accentWeak },
    Text: {
      color: t.text,
      fontSize: 16,
      lineHeight: 23,
      // Android draws a bubble's words 0.7 pt low (A68)
      ...(isAndroid ? { top: -0.7 } : null),
    },
    Text__call: { color: t.text2, fontSize: 14, lineHeight: 20 },
    Link: {
      color: t.action,
      textDecorationLine: 'underline',
      padding: 0,
      ...Platform.select({
        web: {
          display: 'inline' as any as undefined,
        },
        // LinkLines draws it
        android: { textDecorationLine: 'none' },
      }),
    },
    Lines: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      backgroundColor: 'transparent',
    },
    // not 'transparent': React Native reads 0 as no colour and draws black
    Lines__text: { color: '#00000001' },
    Lines__link: {
      color: '#00000001',
      textDecorationLine: 'underline',
      textDecorationColor: t.action,
      padding: 0,
    },
    // design .cline: a call is a quiet centred line with a call icon, not a bubble
    Call: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 8,
    },
    CallText: {
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
      // Android draws the call line 0.7 pt low (A68)
      ...(isAndroid ? { top: -0.7 } : null),
    },
    // design .file: name, size and one tag; a file sent to you waits for Decline / Accept
    File: {
      padding: 12,
      // the board's card is 61 tall, Android's two lines make 60.3
      ...(isAndroid ? { paddingBottom: 12.7 } : null),
      borderRadius: t.radiusLg,
      backgroundColor: t.surface,
    },
    Fh: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    Ft: { flex: 1, minWidth: 0 },
    // Android draws the name 1 pt low against the board (A68)
    Fname: {
      color: t.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
      ...(isAndroid ? { top: -1 } : null),
    },
    Fsize: { color: t.text3, fontSize: 12, lineHeight: 17 },
    Tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 6,
      borderRadius: 4,
    },
    TagText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
    Tag__plain: { backgroundColor: t.bg },
    TagText__plain: { color: t.text2 },
    Tag__bad: { backgroundColor: 'hsla(0, 75%, 50%, 0.12)' },
    TagText__bad: { color: t.missed },
    Tag__ok: { backgroundColor: 'hsla(145, 60%, 40%, 0.14)' },
    TagText__ok: { color: 'hsl(145, 60%, 28%)' },
    Pair: { flexDirection: 'row', gap: 12, marginTop: 12 },
    // design .fbar: a thin bar under a file on the way
    Bar: {
      height: 4,
      marginTop: 10,
      borderRadius: 2,
      overflow: 'hidden',
      backgroundColor: t.lineStrong,
    },
    BarFill: { height: 4, backgroundColor: t.action },
    Btn: {
      height: 36,
      // the board draws the edge inside its 14
      paddingHorizontal: 13,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    Btn__primary: { backgroundColor: t.accent, borderColor: t.accent },
    BtnText: { color: t.action, fontSize: 14, fontWeight: '600' },
    BtnText__primary: { color: t.onAccent },
  }),
)

const File: FC<
  Partial<{
    fileType: string
    url: string
    name: string
    size: number
    state: string
    reject(): void
    incoming: boolean
    accept(): void
    createdByMe: boolean
    transferPercent: number
    // 1:1 chat: the person a file of mine waits for (board chat-file-wait)
    peerName: string
  }>
> = observer(p => {
  const b = getBubbleCss()
  const tag =
    p.state === 'success'
      ? {
          box: b.Tag__ok,
          text: b.TagText__ok,
          label: p.incoming ? intl`Received` : intl`Sent`,
        }
      : p.state === 'failure'
        ? { box: b.Tag__bad, text: b.TagText__bad, label: intl`Not sent` }
        : p.state === 'stopped'
          ? {
              box: b.Tag__plain,
              text: b.TagText__plain,
              label: intl`Canceled`,
            }
          : null
  const waiting = p.state === 'waiting'
  // design chat-file-wait: on the way = bar + 'receiving N%' / 'sending N%'
  const started = p.state === 'started'
  const pct = Math.max(0, Math.min(100, Math.round(p.transferPercent || 0)))
  const size = p.size
    ? formatBytes(p.size, 1).replace(/(\d)([A-Z])/, '$1 $2')
    : ''
  const line = [
    size,
    waiting && !p.incoming && p.peerName ? intl`waiting for ${p.peerName}` : '',
    started ? `${p.incoming ? intl`receiving` : intl`sending`} ${pct}%` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <View style={[b.File, !p.incoming && b.Bubble__me]}>
      <View style={b.Fh}>
        <RnIcon
          path={mdiFileDocumentOutline}
          size={20}
          color={ctx.theme.t.action}
          style={{ flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20 }}
        />
        <View style={b.Ft}>
          <RnText numberOfLines={1} ellipsizeMode='middle' style={b.Fname}>
            {p.name}
          </RnText>
          {!!line && <RnText style={b.Fsize}>{line}</RnText>}
        </View>
        {!!tag && (
          <View style={[b.Tag, tag.box]}>
            {p.state === 'success' && (
              <RnIcon
                path={mdiCheck}
                size={12}
                color={b.TagText__ok.color}
                style={{ flexGrow: 0 }}
              />
            )}
            <RnText style={[b.TagText, tag.text]}>{tag.label}</RnText>
          </View>
        )}
      </View>
      {started && (
        <View style={b.Bar}>
          <View style={[b.BarFill, { width: `${pct}%` }]} />
        </View>
      )}
      {waiting && (
        <View style={b.Pair}>
          <RnTouchableOpacity onPress={p.reject} style={b.Btn}>
            <RnText style={b.BtnText}>
              {p.incoming ? intl`Decline` : intl`Cancel`}
            </RnText>
          </RnTouchableOpacity>
          {p.incoming && (
            <RnTouchableOpacity
              onPress={p.accept}
              style={[b.Btn, b.Btn__primary]}
            >
              <RnText style={[b.BtnText, b.BtnText__primary]}>
                {intl`Accept`}
              </RnText>
            </RnTouchableOpacity>
          )}
        </View>
      )}
    </View>
  )
})

@observer
export class Message extends Component<{
  text: string
  type?: number
  creatorId: string
  file: string
  acceptFile: Function
  rejectFile: Function
  createdByMe: boolean
  peerName?: string
}> {
  onLinkPress = (url: string) => {
    if (isWeb) {
      window.open(url, '_blank', 'noopener')
      return
    }
    // design chat-link-error: a short error toast, no dialog to close
    Linking.openURL(url).catch(() =>
      ctx.toast.error({ message: intlDebug`Could not open this link` }),
    )
  }
  onLinkLongPress = (url: string) => {
    RnPicker.open({
      // design chat-msg-menu: the link as shown, without http(s)://
      title: url.replace(/^https?:\/\//i, ''),
      options: [
        {
          key: 2,
          label: intl`Copy link`,
          icon: mdiContentCopy,
        },
        {
          key: 3,
          label: intl`Share link…`,
          icon: mdiShareVariantOutline,
        },
        {
          key: 0,
          label: intl`Copy message`,
          icon: mdiContentCopy,
        },
        {
          key: 1,
          label: intl`Share message…`,
          icon: mdiShareVariantOutline,
        },
      ],
      onSelect: (k: number) => this.onRnPickerSelect(k, url),
    })
  }
  onMessagePress = () => {
    RnPicker.open({
      options: [
        {
          key: 0,
          label: intl`Copy message`,
          icon: mdiContentCopy,
        },
        {
          key: 1,
          label: intl`Share message…`,
          icon: mdiShareVariantOutline,
        },
      ],
      onSelect: this.onRnPickerSelect,
    })
  }

  onRnPickerSelect = (k: number, url: string) => {
    const message = !k || k === 1 ? this.props.text : url
    if (!k || k === 2) {
      Clipboard.setString(message)
    } else {
      Share.open({ message })
    }
  }

  render() {
    const p = this.props
    const file = p.file as any as ChatFile
    const isImage =
      file && (file.fileType === 'image' || file.fileType === 'video')
    const TextContainer = isWeb ? View : RnTouchableOpacity
    const { text, isTextOnly } = formatChatContent(p)
    const b = getBubbleCss()
    const me = p.createdByMe
    const isCall = !isTextOnly && /"talklen"/.test(p.text || '')

    if (!!text && !file && isCall) {
      const out = p.creatorId === ctx.auth.getCurrentAccount()?.pbxUsername
      return (
        <TextContainer style={b.Call} onLongPress={this.onMessagePress}>
          <RnIcon
            path={out ? mdiPhoneOutgoing : mdiPhoneIncoming}
            size={14}
            color={b.CallText.color}
            style={{ flexGrow: 0 }}
          />
          <RnText style={b.CallText}>{text.trim()}</RnText>
        </TextContainer>
      )
    }

    const past = !file ? pastChatFile(p.text) : null
    if (past) {
      return <PastChatFile {...past} me={!!me} />
    }

    return (
      <View style={[b.Row, me && b.Row__me, !!file && !isImage && b.Row__file]}>
        {!!text && !file && (
          <TextContainer
            style={[b.Bubble, me && b.Bubble__me]}
            onLongPress={this.onMessagePress}
          >
            {isAndroid && <LinkLines text={text.trim()} isCall={!isTextOnly} />}
            <Hyperlink
              onPress={this.onLinkPress}
              linkStyle={b.Link}
              onLongPress={this.onLinkLongPress}
            >
              <RnText style={[b.Text, !isTextOnly && b.Text__call]}>
                {text.trim()}
              </RnText>
            </Hyperlink>
          </TextContainer>
        )}
        {!!file && isImage && <ItemImageVideoChat {...file} />}
        {!!file && !isImage && (
          <File
            {...(p.file as any)}
            accept={() => p.acceptFile(p.file)}
            createdByMe={p.createdByMe}
            peerName={p.peerName}
            reject={() => p.rejectFile(p.file)}
          />
        )}
      </View>
    )
  }
}

// React Native draws an Android underline as one soft pixel at any text size
// (A68). The design's is 1 pt thick, 1 pt under the letters: unseen copies of the
// words, each one pixel lower, stack that pixel up to the same line.
const LinkLines: FC<{ text: string; isCall: boolean }> = ({ text, isCall }) => {
  const b = getBubbleCss()
  // no link without a dot or ://
  if (!/\S(\.|:\/\/)\S/.test(text)) {
    return null
  }
  const px = PixelRatio.get()
  return (
    <>
      {Array.from({ length: Math.max(1, Math.round(px)) }, (_, i) => (
        <View
          key={i}
          style={[
            b.Bubble,
            b.Lines,
            { transform: [{ translateY: 1 + (i - 0.5) / px }] },
          ]}
          pointerEvents='none'
          importantForAccessibility='no-hide-descendants'
        >
          <Hyperlink linkStyle={b.Lines__link}>
            <RnText style={[b.Text, isCall && b.Text__call, b.Lines__text]}>
              {text}
            </RnText>
          </Hyperlink>
        </View>
      ))}
    </>
  )
}

// a past photo/video (after a restart) shows the phone's kept copy like board chat-thread; with no copy: file card
const PastChatFile: FC<{
  id: string
  name: string
  size: number
  me: boolean
}> = ({ id, name, size, me }) => {
  const b = getBubbleCss()
  const fileType = formatFileType(name)
  const [url, setUrl] = useState('')
  useEffect(() => {
    let on = true
    if (fileType === 'image' || fileType === 'video') {
      localChatFile(id, fileType).then(u => on && setUrl(u))
    }
    return () => {
      on = false
    }
  }, [id, fileType])
  if (url) {
    return (
      <View style={[b.Row, me && b.Row__me]}>
        <ItemImageVideoChat
          id={id}
          name={name}
          size={size}
          incoming={!me}
          state='success'
          save='success'
          transferPercent={100}
          fileType={fileType}
          url={url}
          topic_id=''
        />
      </View>
    )
  }
  return (
    <View style={[b.Row, me && b.Row__me, b.Row__file]}>
      <File name={name} size={size} incoming={!me} />
    </View>
  )
}
