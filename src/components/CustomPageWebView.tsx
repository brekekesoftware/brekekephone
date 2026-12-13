import { useRef } from 'react'
import { StyleSheet } from 'react-native'
import type { WebViewMessageEvent, WebViewProps } from 'react-native-webview'
import WebView from 'react-native-webview'
import type { WebViewNavigationEvent } from 'react-native-webview/lib/WebViewTypes'

import { webviewInjectConsoleForward } from '#/components/webviewInjectConsoleForward'
import { webviewInjectSendJsonToRnOnLoad } from '#/components/webviewInjectSendJsonToRnOnLoad'
import { buildWebViewSource, isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { handleWebviewConsoleMessage } from '#/utils/handleWebviewConsoleMessage'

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

type Props = Pick<WebViewProps, 'onLoadStart' | 'onLoadEnd' | 'onError'> & {
  url: string
  onTitle(title: string): void
  onJsLoading(loading: boolean): void
}

export const CustomPageWebView = ({
  url,
  onTitle,
  onJsLoading,
  onLoadStart,
  onLoadEnd,
  onError,
}: Props) => {
  const nLoading = useRef(false)
  const cUrl = useRef('')
  const webview = useRef<WebView<object>>(null)
  // the phone may kill the page while the app is busy (on the iPhone the call AI model runs during a
  //   call): the page then stays white after the call, so load it again
  const onPageKilled = () => {
    console.log('custom page: web content was killed, reloading')
    webview.current?.reload()
  }
  const onLoadStartForLoading = (e: WebViewNavigationEvent) => {
    const cPageUrl = e?.nativeEvent?.url
    if (!cPageUrl || cPageUrl === cUrl.current) {
      return
    }
    nLoading.current = true
    cUrl.current = cPageUrl
    onLoadStart?.(e)
  }
  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const data = e?.nativeEvent?.data
      if (!data) {
        return
      }
      if (handleWebviewConsoleMessage(data)) {
        return
      }
      // check load page 1 time
      if (!nLoading.current) {
        return
      }
      const json = JSON.parse(data)
      if (!json) {
        return
      }
      if (json.title) {
        onTitle(json.title)
      }
      if (typeof json.loading === 'boolean') {
        onJsLoading(json.loading)
        if (!json.loading) {
          nLoading.current = false
        }
      }
    } catch (err) {
      console.error(err)
      return
    }
  }

  const onShouldStartLoadWithRequest = (event: { url: string }) => {
    const callScheme = 'brekekephone://call'
    if (!event || !event.url) {
      return true
    }

    const eurl = event.url.toLowerCase()
    if (!eurl.startsWith(callScheme)) {
      return true
    }

    try {
      const number = new URL(eurl).searchParams.get('number')
      if (number && ctx.call) {
        const decodedNumber = decodeURIComponent(number.trim())
        ctx.call.startCall(decodedNumber)
      }
    } catch (err) {
      console.error(err)
      return true
    }

    return false
  }

  if (!url) {
    return null
  }

  const consoleForwardJs = ctx.debug.isCapturingWebviewLog()
    ? webviewInjectConsoleForward
    : ''

  return (
    <WebView
      ref={webview}
      source={buildWebViewSource(url)}
      onContentProcessDidTerminate={onPageKilled}
      webviewDebuggingEnabled={ctx.debug.isCapturingWebviewLog()}
      injectedJavaScript={consoleForwardJs + js}
      injectedJavaScriptBeforeContentLoaded={
        consoleForwardJs + (isAndroid ? js : '')
      }
      style={css.full}
      bounces={false}
      originWhitelist={['*']}
      javaScriptEnabled={true}
      scalesPageToFit={false}
      onMessage={onMessage}
      onLoadStart={onLoadStartForLoading}
      onLoadEnd={onLoadEnd}
      onError={onError}
      cacheEnabled={true}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
    />
  )
}

const js = `
// https://stackoverflow.com/a/29540461
function addTitleListener() {
  var titleDomNode = document.querySelector('title');
  if (!titleDomNode) {
    // TODO: handle if html has no title
    return false;
  }
  if (document.__alreadyObserving) {
    return true;
  }
  var observer = new MutationObserver(function() {
    sendJsonToRn({ title: document.title });
  });
  observer.observe(titleDomNode, { subtree: true, characterData: true, childList: true });
  document.__alreadyObserving = true;
  return true;
}
// send data to rn to stop loading and with title
function sendJsonToRn(json) {
  json.title = document.title;
  window.ReactNativeWebView.postMessage(JSON.stringify(json));
  addTitleListener();
}
${webviewInjectSendJsonToRnOnLoad()}
sendJsonToRn({
  loading: true,
  title: document.title,
});
`
