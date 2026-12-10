import { observer } from 'mobx-react'
import { Component } from 'react'
import { Platform, StyleSheet } from 'react-native'

import { isCustomPageUrlBuilt } from '#/api/customPage'
import { mdiClose } from '#/assets/icons'
import { CustomPageWebView } from '#/components/CustomPageWebView'
import { Layout } from '#/components/Layout'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'

const css = StyleSheet.create({
  invisible: {
    position: 'absolute',
    width: 0,
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },
  underRingCard: {
    top: 96,
  },
  visible: {
    position: 'relative',
    width: '100%',
    height: '100%',
    opacity: 1,
    overflow: 'hidden',
  },
})

const getVisibleStyle = () => {
  if (Platform.OS === 'web') {
    return [css.visible, { height: '100vh' } as any]
  }
  return css.visible
}

@observer
export class PageCustomPageView extends Component<{
  id: string
}> {
  state = {
    webviewLoading: false,
    webviewError: false,
    jsLoading: false,
  }
  reloadPageWithNewToken = async () => {
    await ctx.auth.reloadCustomPageWithNewToken(this.props.id)
  }

  render() {
    const {
      props: { id },
    } = this

    const cp = ctx.auth.getCustomPageById(id)
    const s = RnStacker.stacks[RnStacker.stacks.length - 1]
    // update title to tab label
    const onTitle = (t: string) => {
      if (!cp || !isCustomPageUrlBuilt(cp.url)) {
        return
      }
      ctx.auth.updateCustomPage({ ...cp, title: t })
    }

    const isVisible =
      s &&
      cp &&
      s.isRoot &&
      s.name == 'PageCustomPage' &&
      RnStacker.stacks.length == 1 &&
      !ctx.call.inPageCallManage &&
      cp.id === ctx.auth.activeCustomPageId
    // onLoadEnd not fire with website load image from url camera
    // so, should be check loading like bellow
    const loaded = !this.state.jsLoading || !this.state.webviewLoading

    const title = cp?.title
      ? cp.title
      : !loaded
        ? intl`Loading...`
        : intl`PBX user settings`
    const description = !loaded
      ? intl`Loading...`
      : this.state.webviewError
        ? // TODO:
          ''
        : ''

    const openedByRing = cp?.incoming === 'open' && ctx.call.calls.length > 0

    return (
      <Layout
        title={title}
        description={description}
        host={cp?.url && /^https?:\/\/([^/?#]+)/.exec(cp.url)?.[1]}
        {...(openedByRing
          ? {
              compact: true,
              iconRights: [mdiClose],
              iconRightColors: [ctx.theme.t.text2],
              iconRightFuncs: [ctx.nav.goToPageIndex],
            }
          : {
              backLabel: intl`Settings`,
              menu: 'settings',
              onBack: ctx.nav.goToPageSettings,
              onReload: this.reloadPageWithNewToken,
              subMenu: id,
            })}
        isFullContent
        style={
          isVisible
            ? [
                getVisibleStyle(),
                // design: while the call still rings, the page starts under the floating ringing card
                openedByRing &&
                  !!ctx.call.getCallInNotify() &&
                  !ctx.call.inPageCallManage &&
                  css.underRingCard,
              ]
            : css.invisible
        }
      >
        {!!cp?.url && isCustomPageUrlBuilt(cp.url) && (
          <CustomPageWebView
            url={cp.url}
            onTitle={onTitle}
            onJsLoading={jsLoading => this.setState({ jsLoading })}
            onLoadStart={() => this.setState({ webviewLoading: true })}
            onLoadEnd={e =>
              this.setState({
                webviewLoading: false,
                webviewError:
                  e &&
                  'code' in e.nativeEvent &&
                  typeof e.nativeEvent.code === 'number',
              })
            }
            onError={() => this.setState({ webviewError: true })}
          />
        )}
      </Layout>
    )
  }
}
