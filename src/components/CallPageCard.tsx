import { observer } from 'mobx-react'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { mdiLock } from '#/assets/icons'
import { RnText } from '#/components/RnText'
import { SmartImage } from '#/components/SmartImage'
import { ctx } from '#/stores/ctx'
import { pageHost } from '#/utils/pageHost'

// design incoming-page / call-page .cpage: the caller's picture is a web page,
// so it shows in a card (page title, host with a lock) at a fixed height
const css = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    marginHorizontal: 16,
    marginTop: 8,
    borderWidth: 1,
    overflow: 'hidden',
    flexShrink: 1,
  },
  head: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  host: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hostText: {
    fontSize: 12,
    lineHeight: 16,
  },
  // design .cpage .web: 11rem; on a short screen it shrinks, never under 96
  web: {
    flexBasis: 176,
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 176,
    minHeight: 96,
    width: '100%',
  },
})

export const CallPageCard = observer(
  ({
    uri,
    incoming,
    urlInfo,
  }: {
    uri: string
    incoming: boolean
    urlInfo?: string
  }) => {
    const [title, setTitle] = useState('')
    const t = ctx.theme.t
    const host = pageHost(uri)
    const secure = uri.toLowerCase().startsWith('https:')
    return (
      <View
        style={[
          css.card,
          {
            borderColor: t.line,
            borderRadius: t.radius,
            backgroundColor: t.bg,
          },
        ]}
      >
        <View style={[css.head, { borderBottomWidth: 1, borderColor: t.line }]}>
          <RnText numberOfLines={1} style={[css.title, { color: t.text }]}>
            {title || host}
          </RnText>
          {!!host && (
            <View style={css.host}>
              {secure && (
                <Svg height={14} viewBox='0 0 24 24' width={14}>
                  <Path d={mdiLock} fill={t.text3} />
                </Svg>
              )}
              <RnText
                numberOfLines={1}
                style={[css.hostText, { color: t.text3 }]}
              >
                {host}
              </RnText>
            </View>
          )}
        </View>
        <SmartImage
          uri={uri}
          style={css.web}
          incoming={incoming}
          urlInfo={urlInfo}
          onTitle={setTitle}
          // boards call-page-loading / call-page-failed: Loading… and the app's own error block
          pageCard
        />
      </View>
    )
  },
)
