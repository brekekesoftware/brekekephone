import { observer } from 'mobx-react'
import { Component } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { isCustomPageUrlBuilt } from '#/api/customPage'
import { mdiClose, mdiCloudOffOutline } from '#/assets/icons'
import { CustomPageWebView } from '#/components/CustomPageWebView'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'
import { themed } from '#/stores/themeStore'
import { boxHeight } from '#/utils/largeFont'

const getCss = themed(t =>
  StyleSheet.create({
    Content: { flex: 1 },
    Cover: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 64,
      backgroundColor: t.bg,
    },
    Icon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    Title: { color: t.text, fontSize: 20, lineHeight: 28, fontWeight: '600' },
    Help: {
      marginTop: 4,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
    Loading: { marginTop: 16, color: t.text3, fontSize: 14 },
    Primary: {
      ...boxHeight(48),
      marginTop: 24,
      paddingHorizontal: 24,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
  }),
)

const css = StyleSheet.create({
  invisible: {
    position: 'absolute',
    width: 0,
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },
  underRingCard: {
    top: 92,
  },
  visible: {
    position: 'relative',
    width: '100%',
    height: '100%',
    opacity: 1,
    // visible: the tab bar runs under the home bar (Footer bottom -tabBar.reach)
    overflow: 'visible',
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
    jsLoading: true,
    buildFailed: false,
  }
  componentDidMount() {
    this.buildUrl()
  }
  buildUrl = () => {
    this.setState({ buildFailed: false })
    void ctx.auth.ensureCustomPageUrlBuilt(this.props.id).then(ok => {
      if (!ok) {
        this.setState({ buildFailed: true })
      }
    })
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

    const title = cp?.title || intl`PBX user settings`
    const host = cp?.url && /^https?:\/\/([^/?#]+)/.exec(cp.url)?.[1]
    const failed =
      this.state.webviewError ||
      (this.state.buildFailed && !(cp?.url && isCustomPageUrlBuilt(cp.url)))
    const tcss = getCss()

    const openedByRing = cp?.incoming === 'open' && ctx.call.calls.length > 0

    return (
      <Layout
        title={title}
        description=''
        host={host}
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
              onReload: failed ? undefined : this.reloadPageWithNewToken,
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
        <View style={tcss.Content}>
          {!failed && !!cp?.url && isCustomPageUrlBuilt(cp.url) && (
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
          {failed ? (
            <View style={tcss.Cover}>
              <View style={tcss.Icon}>
                <RnIcon
                  path={mdiCloudOffOutline}
                  color={ctx.theme.t.text3}
                  size={32}
                />
              </View>
              <RnText style={tcss.Title}>{intl`This page didn't open`}</RnText>
              <RnText style={tcss.Help}>
                {intl`${host} did not answer. Check the connection, then try again.`}
              </RnText>
              <RnTouchableOpacity
                onPress={() => {
                  this.setState({ webviewError: false, jsLoading: true })
                  this.buildUrl()
                }}
                style={tcss.Primary}
              >
                <RnText style={tcss.PrimaryText}>{intl`Try again`}</RnText>
              </RnTouchableOpacity>
            </View>
          ) : (
            (!loaded || !cp?.url || !isCustomPageUrlBuilt(cp.url)) && (
              <View style={tcss.Cover}>
                <ActivityIndicator size='large' color={ctx.theme.t.action} />
                <RnText style={tcss.Loading}>{intl`Loading…`}</RnText>
              </View>
            )
          )}
        </View>
      </Layout>
    )
  }
}
