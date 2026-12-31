// main entry for the create-react-app web bundle

import { observer } from 'mobx-react'
import qs from 'qs'
import type { ReactElement } from 'react'
import { useEffect, useState } from 'react'
import { isAndroid, isIOS } from 'react-device-detect'
import { StyleSheet, View } from 'react-native'
import type Url from 'url-parse'

import { mdiPhone } from '#/assets/icons'
// @ts-ignore
import { App as RnApp } from '#/components/App.tsx'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { bundleIdentifier, isWeb } from '#/config'
import { isEmbed, webRootId } from '#/embed/polyfill'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { parse } from '#/utils/deeplink-parse'
import { resolveOpenInBrowserChoice } from '#/utils/waitOpenInBrowserChoice'

// only insert css that affect this root id
const globalCss = `
#${webRootId} {
  width: 100vw;
  height: 100vh;
  display: flex;
}
#${webRootId} * {
  outline: none !important;
  box-sizing: border-box;
}
#${webRootId} a {
  text-decoration: none;
}
`

// closing the tab sends BYE, else the other side waits for the PBX's 30 s media timeout
window.addEventListener('pagehide', () =>
  ctx.call.calls.forEach(c => c.hangup()),
)

requestAnimationFrame(() => {
  const s = document.createElement('style')
  s.type = 'text/css'
  s.appendChild(document.createTextNode(globalCss.trim()))
  const h = document.head || document.getElementsByTagName('head')[0]
  h.appendChild(s)
})

const css = StyleSheet.create({
  WebApp: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    position: isWeb && !isEmbed ? ('fixed' as 'absolute') : 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  Land: { flex: 1, alignSelf: 'stretch', width: '100%', maxWidth: 480 },
  Welcome: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  AppMark: {
    width: 80,
    height: 80,
    borderRadius: 20,
    marginBottom: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  AppName: { fontSize: 30, lineHeight: 40, fontWeight: 'bold' },
  Help: {
    maxWidth: 272,
    marginTop: 8,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  Acts: { paddingHorizontal: 16, paddingBottom: 40, gap: 12 },
  Btn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  BtnText: { fontSize: 16, fontWeight: '600' },
})

export const App = observer(() => {
  const [isBrowser, setIsBrowser] = useState(
    (!isIOS && !isAndroid) || window.brekekeOem?.openInApp === false,
  )
  const isBrowserOrEmbed = isBrowser || isEmbed

  useEffect(() => {
    if (isBrowserOrEmbed) {
      resolveOpenInBrowserChoice()
    }
  }, [isBrowserOrEmbed])

  let child: ReactElement | null = null
  if (isBrowserOrEmbed) {
    child = <RnApp />
  } else {
    const params = parse(window.location as any as Url<any>)
    const q = qs.stringify(params)
    const appUrl = isIOS
      ? `brekekephone://open?${q}`
      : `intent://open?${q}#Intent;scheme=brekekephone;package=${bundleIdentifier};end`
    const t = ctx.theme.t
    child = (
      <View style={css.Land}>
        <View style={css.Welcome}>
          <View style={[css.AppMark, { backgroundColor: t.accent }]}>
            <RnIcon path={mdiPhone} color={t.onAccent} size={40} />
          </View>
          <RnText style={[css.AppName, { color: t.text }]}>
            Brekeke Phone
          </RnText>
          <RnText style={[css.Help, { color: t.text3 }]}>
            {intl`The app rings even while this page is closed.`}
          </RnText>
        </View>
        <View style={css.Acts}>
          <a href={appUrl}>
            <RnTouchableOpacity
              style={[
                css.Btn,
                { borderRadius: t.btnRadius, backgroundColor: t.accent },
              ]}
            >
              <RnText style={[css.BtnText, { color: t.onAccent }]}>
                {intl`Open in app`}
              </RnText>
            </RnTouchableOpacity>
          </a>
          <RnTouchableOpacity
            onPress={() => setIsBrowser(true)}
            style={css.Btn}
          >
            <RnText style={[css.BtnText, { color: t.action }]}>
              {intl`Open in browser`}
            </RnText>
          </RnTouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View
      style={[
        css.WebApp,
        !isBrowserOrEmbed && { backgroundColor: ctx.theme.t.bg },
      ]}
    >
      {child}
    </View>
  )
})

export default App
