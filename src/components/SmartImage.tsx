import { useEffect, useMemo, useRef, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import type { WebViewMessageEvent } from 'react-native-webview'
import WebView from 'react-native-webview'
import type { WebViewNavigationEvent } from 'react-native-webview/lib/WebViewTypes'

import { mdiCloudOffOutline } from '#/assets/icons'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { webviewInjectConsoleForward } from '#/components/webviewInjectConsoleForward'
import { webviewInjectSendJsonToRnOnLoad } from '#/components/webviewInjectSendJsonToRnOnLoad'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { checkImageUrl } from '#/utils/checkImageUrl'
import { handleWebviewConsoleMessage } from '#/utils/handleWebviewConsoleMessage'
import { pageHost } from '#/utils/pageHost'

const css = StyleSheet.create({
  image: {
    overflow: 'hidden',
    backgroundColor: 'white',
  },
  imageError: {
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 100,
  },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#00000030',
    overflow: 'hidden',
    zIndex: 100,
  },
  full: {
    width: '100%',
    height: '100%',
  },
  // the page card's Loading… / error block (boards call-page-loading, call-page-failed)
  state: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  stateTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  stateSub: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  stateBtn: {
    marginTop: 4,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  stateBtnText: {
    fontSize: 16,
    fontWeight: '600',
  },
})

const js = `(function() {
  function sendJsonToRn(json) {
    window.ReactNativeWebView.postMessage(JSON.stringify(json));
  }
  function addViewport() {
    if (document.__brekekeViewportAdded || !document.head) {
      return;
    }
    document.__brekekeViewportAdded = true;
    var meta = document.createElement('meta');
    meta.setAttribute('content', 'width=width, initial-scale=0.5, maximum-scale=0.5, user-scalable=2.0');
    meta.setAttribute('name', 'viewport');
    document.head.appendChild(meta);
  }
  addViewport();
  document.addEventListener('DOMContentLoaded', addViewport);
  ${webviewInjectSendJsonToRnOnLoad()}
})();`
// Aiphone nurse-call WebToApp I/F: no-op stubs so the content's WebInterface.* calls
// don't fall back to its own dummy. Injected before content load when the feature is on.
const stubJs =
  'window.WebInterface = { display10key(){}, displayPhoneControl(){}, updateUrlString(){}, callMainPage(){}, closePhoneControl(){} };'
enum StatusImage {
  loading = 0,
  loaded = 1,
  error = 2,
}

const getNoCacheUri = (uri: string) => {
  const sep = uri.includes('?') ? '&' : '?'
  return `${uri}${sep}nocache=${Date.now()}`
}

export const SmartImage = ({
  uri,
  style,
  incoming,
  urlInfo,
  onTitle,
  pageCard,
  name,
}: {
  uri: string
  style: object
  incoming: boolean
  urlInfo?: string
  // a web page picture: its title, for the call screen's page card
  onTitle?: (title: string) => void
  // the call screen's page card: Loading… and the app's own error block with Try again
  pageCard?: boolean
  // the caller: a photo that did not load shows their initials (board call-photo-failed)
  name?: string
}) => {
  const [statusImageLoading, setStatusImageLoading] = useState(
    StatusImage.loading,
  )
  // Try again on the page card: a new WebView (key), the page loads from the start
  const [reloads, setReloads] = useState(0)
  const [errSize, setErrSize] = useState(0)
  const onErrLayout = (e: { nativeEvent: { layout: { width: number } } }) =>
    setErrSize(e.nativeEvent.layout.width)
  const cUrl = useRef(uri)
  const webviewRef = useRef<WebView<object>>(null)
  const firedRef = useRef(false)
  useEffect(() => {
    setStatusImageLoading(0)
    firedRef.current = false
  }, [uri])
  const aiphoneOn = ctx.auth.aiphoneNurseCallEnabled()
  useEffect(() => {
    if (
      !aiphoneOn ||
      !urlInfo ||
      statusImageLoading !== StatusImage.loaded ||
      firedRef.current
    ) {
      return
    }
    firedRef.current = true
    const hc = ctx.auth.getCurrentAccount()?.pbxUsername ?? ''
    webviewRef.current?.injectJavaScript(
      `try { window.updatePhoneState && window.updatePhoneState(${JSON.stringify(urlInfo)}, ${JSON.stringify(hc)}, 2, 0); } catch (e) {} true;`,
    )
  }, [aiphoneOn, urlInfo, statusImageLoading])

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const data = event?.nativeEvent?.data
      if (handleWebviewConsoleMessage(data)) {
        return
      }
      // for sure just update load page 1 time
      if (statusImageLoading === StatusImage.loaded) {
        return
      }
      if (!data) {
        return
      }
      const json = JSON.parse(data)
      if (!json) {
        return
      }
      if (typeof json.loading === 'boolean' && json.loading === false) {
        setStatusImageLoading(v =>
          v === StatusImage.error ? v : StatusImage.loaded,
        )
      }
    } catch (err) {
      console.error(err)
      return
    }
  }
  // for case Webview load  live stream camera url:
  // onLoadEnd, onLoad do not fire
  // we should be check url same or not to update loading status
  const onLoadStart = (e: WebViewNavigationEvent) => {
    const cPageUrl = e?.nativeEvent?.url
    if (!cPageUrl || cPageUrl === cUrl.current) {
      return
    }
    cUrl.current = cPageUrl
    // the page navigated by itself: without this the new page never gets updatePhoneState,
    // because firedRef is otherwise only cleared when the avatar url changes
    firedRef.current = false
    setStatusImageLoading(StatusImage.loading)
  }
  const onLoadEnd = (e: { nativeEvent?: { title?: string } }) => {
    // load end comes after a failed load too: the error stays
    setStatusImageLoading(v =>
      v === StatusImage.error ? v : StatusImage.loaded,
    )
    const title = e?.nativeEvent?.title?.trim()
    if (onTitle && title && !/^https?:\/\//i.test(title)) {
      onTitle(title)
    }
  }
  const onImageLoadError = () => {
    setStatusImageLoading(StatusImage.error)
  }
  const onImageLoad = () => {
    setStatusImageLoading(StatusImage.loaded)
  }
  // board call-page-failed: an HTTP error (main page) or no answer is a failed page, not
  // a loaded one (before, the web view's own error page filled the card)
  const onHttpError = () => {
    setStatusImageLoading(StatusImage.error)
  }
  const reload = () => {
    cUrl.current = uri
    firedRef.current = false
    setStatusImageLoading(StatusImage.loading)
    setReloads(n => n + 1)
  }
  const t = ctx.theme.t
  const isImageUrl =
    (ctx.auth.phoneappliEnabled() && !incoming) || checkImageUrl(uri)

  const nocacheUri = useMemo(() => getNoCacheUri(uri), [uri])
  const consoleForwardJs = ctx.debug.isCapturingWebviewLog()
    ? webviewInjectConsoleForward
    : ''
  return (
    <View
      style={[
        css.image,
        // board call-photo-loading: an image photo waits on a plain light disc
        isImageUrl ? { backgroundColor: ctx.theme.t.surface } : null,
        style,
      ]}
    >
      {!pageCard && !statusImageLoading && !isImageUrl && (
        <ActivityIndicator
          size='small'
          color='white'
          style={[css.loading, css.full]}
        />
      )}
      {!uri ? null : !isImageUrl ? (
        <WebView
          key={`page-${reloads}`}
          ref={webviewRef}
          source={{ uri }}
          webviewDebuggingEnabled={ctx.debug.isCapturingWebviewLog()}
          injectedJavaScript={consoleForwardJs + js}
          injectedJavaScriptBeforeContentLoaded={
            consoleForwardJs + (aiphoneOn ? stubJs : '') + (isAndroid ? js : '')
          }
          style={[css.image, css.full]}
          bounces={false}
          onLoadStart={onLoadStart}
          onMessage={onMessage}
          onLoadEnd={onLoadEnd}
          onHttpError={onHttpError}
          onError={onHttpError}
          originWhitelist={['*']}
          javaScriptEnabled={true}
          scalesPageToFit={false}
          userAgent={ctx.auth.getUserAgentConfig()}
        />
      ) : (
        <Image
          source={{
            uri: nocacheUri,
          }}
          // no white of its own: it covered the light disc until the photo came
          style={css.full}
          onError={onImageLoadError}
          onLoad={onImageLoad}
          resizeMode='cover'
        />
      )}
      {pageCard && statusImageLoading === StatusImage.loading && (
        <View style={[css.state, css.full, { backgroundColor: t.bg }]}>
          <ActivityIndicator size='small' color={t.text2} />
          <RnText style={[css.stateSub, { color: t.text2 }]}>
            {intl`Loading…`}
          </RnText>
        </View>
      )}
      {pageCard && statusImageLoading === StatusImage.error && (
        <View style={[css.state, css.full, { backgroundColor: t.bg }]}>
          <RnIcon path={mdiCloudOffOutline} color={t.text3} size={24} />
          <RnText style={[css.stateTitle, { color: t.text }]}>
            {intl`This page didn’t open`}
          </RnText>
          <RnText style={[css.stateSub, { color: t.text3 }]}>
            {intl`${pageHost(uri)} did not answer. Check the connection, then try again.`}
          </RnText>
          <RnTouchableOpacity
            onPress={reload}
            style={[
              css.stateBtn,
              { borderColor: t.line, borderRadius: t.radius },
            ]}
          >
            <RnText style={[css.stateBtnText, { color: t.action }]}>
              {intl`Try again`}
            </RnText>
          </RnTouchableOpacity>
        </View>
      )}
      {/* board call-photo-failed: the initials, like a person with no photo (before: a picture icon) */}
      {statusImageLoading === StatusImage.error && isImageUrl && (
        <View style={[css.imageError, css.full]} onLayout={onErrLayout}>
          {!!name && !!errSize && (
            <PeerAvatar name={name} size={errSize} style={{ marginRight: 0 }} />
          )}
        </View>
      )}
    </View>
  )
}
