import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native'
import type { WebViewMessageEvent } from 'react-native-webview'
import WebView from 'react-native-webview'
import type { WebViewNavigationEvent } from 'react-native-webview/lib/WebViewTypes'

import noPhoto from '#/assets/no_photo.png'

import { webviewInjectConsoleForward } from '#/components/webviewInjectConsoleForward'
import { webviewInjectSendJsonToRnOnLoad } from '#/components/webviewInjectSendJsonToRnOnLoad'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { checkImageUrl } from '#/utils/checkImageUrl'
import { handleWebviewConsoleMessage } from '#/utils/handleWebviewConsoleMessage'

const noPhotoImg = typeof noPhoto === 'string' ? { uri: noPhoto } : noPhoto

const css = StyleSheet.create({
  image: {
    overflow: 'hidden',
    backgroundColor: 'white',
  },
  imageError: {
    overflow: 'hidden',
    backgroundColor: 'white',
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
}: {
  uri: string
  style: object
  incoming: boolean
  urlInfo?: string
  // a web page picture: its title, for the call screen's page card
  onTitle?: (title: string) => void
}) => {
  const [statusImageLoading, setStatusImageLoading] = useState(
    StatusImage.loading,
  )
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
        setStatusImageLoading(StatusImage.loaded)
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
    setStatusImageLoading(StatusImage.loaded)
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
  const onHttpError = () => {
    setStatusImageLoading(StatusImage.loaded)
  }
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
        // board call-photo-loading: an image photo waits on a plain light disc;
        // kept under the photo, since iOS says 'loaded' ~0.2 s before it paints
        isImageUrl ? { backgroundColor: ctx.theme.t.surface } : null,
        style,
      ]}
    >
      {!statusImageLoading && !isImageUrl && (
        <ActivityIndicator
          size='small'
          color='white'
          style={[css.loading, css.full]}
        />
      )}
      {!uri ? null : !isImageUrl ? (
        <WebView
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
          style={[css.image, css.full]}
          onError={onImageLoadError}
          onLoad={onImageLoad}
          resizeMode='cover'
        />
      )}
      {statusImageLoading === StatusImage.error && isImageUrl && (
        <Image
          source={noPhotoImg}
          style={[css.imageError, css.full]}
          resizeMode='cover'
        />
      )}
    </View>
  )
}
