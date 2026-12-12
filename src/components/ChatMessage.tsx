import Clipboard from '@react-native-clipboard/clipboard'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { Component } from 'react'
import { Dimensions, Linking, Platform, StyleSheet, View } from 'react-native'
import Hyperlink from 'react-native-hyperlink'
import Share from 'react-native-share'

import { mdiContentCopy, mdiDotsHorizontal, mdiFile } from '#/assets/icons'
import { ItemImageVideoChat } from '#/components/ItemImageVideoChat'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { v } from '#/components/variables'
import { isWeb } from '#/config'
import type { ChatFile } from '#/stores/chatStore'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { formatChatContent } from '#/utils/formatChatContent'

// design .msg: a bubble up to 80% wide, theirs on the left in grey, mine on the right in the accent tint
const getBubbleCss = themed(t =>
  StyleSheet.create({
    Row: { marginTop: 8, maxWidth: '80%', alignSelf: 'flex-start' },
    Row__me: { alignSelf: 'flex-end' },
    Bubble: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: t.radiusLg,
      backgroundColor: t.surface,
    },
    Bubble__me: { backgroundColor: t.accentWeak },
    Text: { color: t.text, fontSize: 16, lineHeight: 23 },
    // a call log line ('Outgoing call, duration: 0:07') is the design's quiet text-2, not the old orange
    Text__call: { color: t.text2, fontSize: 14, lineHeight: 20 },
  }),
)

const css = StyleSheet.create({
  Message: {
    position: 'relative',
    overflow: 'hidden',
  },
  //
  File: {
    marginTop: 0,
  },
  Image: {
    width: 150,
    height: 150,
  },

  Message_File_Button_Wrapper: {
    flexDirection: 'row',
  },
  Message_File_Button: {
    flex: 1,
    paddingVertical: 1,
    paddingHorizontal: 8,
    fontSize: 12,
    marginTop: 4,
    borderRadius: 4,
  },
  Message_File_Cancel_Button: {
    color: v.colors.danger,
    borderWidth: 1,
    borderColor: v.colors.danger,
  },
  Message_File_Accept_Button: {
    backgroundColor: v.colors.primary,
    borderWidth: 1,
    borderColor: v.colors.primary,
    marginLeft: 4,
    color: '#fff',
  },
  Message_File_Preview_Wrapper: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  Message_File_Preview_Info: {
    marginLeft: 5,
    ...Platform.select({
      web: {
        width: 'calc(100vw - 119px)' as any,
      },
      default: {
        width: Dimensions.get('screen').width - 119,
      },
    }),
  },
  Message_File_Preview_Info_Size: {
    color: '#9e9e9e',
    fontSize: 13,
  },
  Message_File_Preview_Status: {
    fontWeight: v.fontWeight,
  },
  Message_File_Preview_Status__Success: {
    color: v.colors.primary,
  },
  Message_File_Preview_Status__Failed: {
    color: v.colors.danger,
  },

  Link: {
    color: v.colors.primary,
    padding: 0,
    ...Platform.select({
      web: {
        display: 'inline' as any as undefined,
      },
    }),
  },
})

const File: FC<
  Partial<{
    fileType: string
    url: string
    name: string
    size: string
    state: string
    reject(): void
    incoming: boolean
    accept(): void
    createdByMe: boolean
  }>
> = observer(p => (
  <View style={[css.File, css.Message]}>
    <View>
      <View style={css.Message_File_Preview_Wrapper}>
        <View>
          <RnIcon path={mdiFile} size={20} />
        </View>
        <View style={css.Message_File_Preview_Info}>
          <RnText numberOfLines={1}>{p.name}</RnText>
        </View>
      </View>
      <RnText style={css.Message_File_Preview_Info_Size}>{p.size} KB</RnText>
      <View style={css.Message_File_Button_Wrapper}>
        {p.state === 'waiting' && p.fileType !== 'image' && (
          <RnTouchableOpacity onPress={p.reject}>
            <RnText
              style={[css.Message_File_Button, css.Message_File_Cancel_Button]}
            >
              Cancel
            </RnText>
          </RnTouchableOpacity>
        )}
        {p.incoming && p.state === 'waiting' && p.fileType !== 'image' && (
          <RnTouchableOpacity onPress={p.accept}>
            <RnText
              style={[css.Message_File_Button, css.Message_File_Accept_Button]}
            >
              Accept
            </RnText>
          </RnTouchableOpacity>
        )}
      </View>
      {p.state === 'success' && p.fileType !== 'image' && (
        <RnText
          style={[
            css.Message_File_Preview_Status,
            css.Message_File_Preview_Status__Success,
          ]}
        >
          ({intl`Success`})
        </RnText>
      )}
      {p.state === 'failure' && p.fileType !== 'image' && (
        <RnText
          style={[
            css.Message_File_Preview_Status,
            css.Message_File_Preview_Status__Failed,
          ]}
        >
          ({intl`Failed`})
        </RnText>
      )}
      {p.state === 'stopped' && p.fileType !== 'image' && (
        <RnText
          style={[
            css.Message_File_Preview_Status,
            css.Message_File_Preview_Status__Failed,
          ]}
        >
          ({intl`Canceled`})
        </RnText>
      )}
    </View>
  </View>
))

@observer
export class Message extends Component<{
  text: string
  type?: number
  creatorId: string
  file: string
  acceptFile: Function
  rejectFile: Function
  createdByMe: boolean
}> {
  onLinkPress = (url: string) => {
    if (isWeb) {
      window.open(url, '_blank', 'noopener')
      return
    }
    if (!Linking.canOpenURL(url)) {
      RnAlert.error({
        message: intlDebug`Can not open the url`,
      })
    } else {
      Linking.openURL(url)
    }
  }
  onLinkLongPress = (url: string) => {
    RnPicker.open({
      options: [
        {
          key: 2,
          label: intl`Copy link`,
          icon: mdiDotsHorizontal,
        },
        {
          key: 3,
          label: intl`Share link to external app`,
          icon: mdiDotsHorizontal,
        },
        {
          key: 0,
          label: intl`Copy message`,
          icon: mdiContentCopy,
        },
        {
          key: 1,
          label: intl`Share message to external app`,
          icon: mdiDotsHorizontal,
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
          label: intl`Share message to external app`,
          icon: mdiDotsHorizontal,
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

    return (
      <View style={[b.Row, me && b.Row__me]}>
        {!!text && !file && (
          <TextContainer
            style={[b.Bubble, me && b.Bubble__me]}
            onLongPress={this.onMessagePress}
          >
            <Hyperlink
              onPress={this.onLinkPress}
              linkStyle={css.Link}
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
            reject={() => p.rejectFile(p.file)}
          />
        )}
      </View>
    )
  }
}
