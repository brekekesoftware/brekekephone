import { action, observable, runInAction } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import type { NativeEventSubscription } from 'react-native'
import {
  AppState,
  Dimensions,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import {
  mdiAccountPlus,
  mdiAlphaPCircle,
  mdiChat,
  mdiCloudOffOutline,
  mdiDialpad,
  mdiMicrophoneOff,
  mdiPause,
  mdiPhone,
  mdiPhoneForward,
  mdiPhoneHangup,
  mdiRecordCircle,
  mdiVideo,
  mdiVideoOff,
  mdiVolumeHigh,
} from '#/assets/icons'
import { AiModelSheet } from '#/components/AiModelSheet'
import { BrekekeGradient } from '#/components/BrekekeGradient'
import { ButtonIcon } from '#/components/ButtonIcon'
import { CallCaptions, CaptionsButton } from '#/components/CallCaptions'
import { IncomingItemWithTimer } from '#/components/CallNotify'
import { CallPageCard } from '#/components/CallPageCard'
import { CallVideosCarousel } from '#/components/CallVideosCarousel'
import { HeldCallCard } from '#/components/HeldCallCard'
import { Layout } from '#/components/Layout'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnIcon, RnTouchableOpacity } from '#/components/Rn'
import { RnText } from '#/components/RnText'
import { sheetBottomPad } from '#/components/RootView'
import { SmartImage } from '#/components/SmartImage'
import { ActivityIndicator } from '#/components/Spinner'
import { ThemeTexture } from '#/components/ThemeTexture'
import { VideoPlayer } from '#/components/VideoPlayer'
import { defaultTimeout, isAndroid, isWeb } from '#/config'
import { PageCallTransferAttend } from '#/pages/PageCallTransferAttend'
import type { Call, CallConfigKey } from '#/stores/Call'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { bannerPhoto, isPagePicture } from '#/utils/checkImageUrl'
import { checkMutedRemoteUser } from '#/utils/checkMutedRemoteUser'
import { isCallConnWeak } from '#/utils/getConnectionStatus'
import { toggleHoldWithToast } from '#/utils/holdToast'
import { fontState, isLarge as isLargeFont, tall } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'
import { monogram } from '#/utils/monogram'
import { avatarPending, realAvatar } from '#/utils/realAvatar'
import { waitTimeout } from '#/utils/waitTimeout'

const { width, height } = Dimensions.get('window')
// board .ring 3rem / .endrow 2.5rem are from the screen edge (frame with no home bar); the root
// already leaves out the home bar, so only the rest is kept, at least 6 above it (iPhone)
export const callEndGap = (design: number, bottom: number) =>
  Math.max(design, bottom + 6) - bottom
const minSizeH = height * 0.3
const minSizeW = width * 0.8
const minSizeImageWrapper = minSizeH > minSizeW ? minSizeW : minSizeH
const answerGreen = 'hsl(145, 60%, 38%)'

const css = StyleSheet.create({
  BtnSwitchCamera: {
    position: 'absolute',
    top: 10, // header compact height
    right: 10,
    zIndex: 100,
  },
  cameraStyle: {
    position: 'absolute',
    top: 50,
    right: 10,
    zIndex: 100,
  },
  Video: {
    flex: 1,
    alignSelf: 'stretch',
    marginHorizontal: 16,
    overflow: 'hidden',
    backgroundColor: '#111',
  },
  VideoRing: {
    flex: 0,
    height: 248,
    alignItems: 'center',
    justifyContent: 'center',
  },
  VideoRingFace: { marginTop: 0, marginBottom: 12 },
  VideoRingIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, height: 20 },
  VideoRingTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  VideoRingText: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  VideoOff: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  VideoOffAv: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  // own lineHeight: RnText's 20 pt line cut the 40 pt letter to a thin bar
  VideoOffAvText: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '700',
    color: '#202530',
  },
  VideoOffText: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: '#fff',
  },
  VideoTag: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'hsla(0, 0%, 0%, 0.6)',
  },
  VideoTagName: {
    color: 'white',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  VideoTagTime: {
    marginLeft: 6,
    color: 'white',
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  Wait: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    // no bottom padding: with Back drawn over the page the words sit on the page centre like board call-connecting
    // (a bottom padding of 96 put them 47 pt high, iPhone)
  },
  WaitHand: {
    alignItems: 'center',
    gap: 16,
    paddingTop: 40,
  },
  WaitText: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '600',
  },
  VideoMini: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 12,
    paddingBottom: 6,
    paddingHorizontal: 24,
  },
  VideoMiniName: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  VideoMiniTime: {
    fontSize: 16,
    lineHeight: 22,
    fontVariant: ['tabular-nums'],
  },
  VideoMiniHold: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  VideoMiniHoldText: { fontWeight: '600' },
  // design: 4 columns, 4rem circles with a 1.75rem icon, 0.5rem to a 0.75rem label, 1.25rem between rows
  BtnFuncCalls: {
    width: '25%',
    marginHorizontal: 0,
    marginBottom: 20,
  },
  BtnFuncCalls_Btn: {
    padding: 18,
  },
  BtnFuncCalls_Name: {
    paddingTop: 8,
    fontSize: 12,
    lineHeight: 17,
  },
  Btns_Hidden: {
    opacity: 0,
  },
  Btns_Inner: {
    flexDirection: 'row',
    alignSelf: 'center',
    width,
    maxWidth: 420,
    paddingHorizontal: 12,
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  Btns_Space: {
    height: 20,
  },
  Btns_VerticalMargin: {
    flex: 1,
  },
  Hangup: {
    marginBottom: 40,
  },
  Hangup_incoming: {
    marginLeft: 180,
  },
  Hangup_answer: {
    marginRight: 180,
  },
  Hangup_incomingText: {
    bottom: undefined,
    top: 100,
  },
  Hangup_incomingText_avoidLargeImg: {
    bottom: undefined,
    top: 200,
  },
  HeldCalls: {
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
    // over the video in a video call (it was hidden under it)
    zIndex: 2,
  },
  Image_wrapper: {
    marginHorizontal: 24,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: minSizeImageWrapper,
    minWidth: minSizeImageWrapper,
  },
  ImageSize: {
    height: 130,
    width: 130,
    borderRadius: 75,
  },
  ImageLargeSize: {
    height: '100%',
    width: (height * 30) / 100,
    backgroundColor: 'white',
  },
  // no face: the name starts 2rem from the top like the design .callhead
  styleTextBottom: {
    marginTop: 32,
  },
  Hangup_avoidAvatar: {
    top: '35%',
  },
  Hangup_avoidAvatar_Large: {
    top: '60%',
  },
  LoadingFullScreen: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'white',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 101,
  },
  hidden: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    top: '-100%',
    left: '-100%',
  },
  viewHangupBtns: {
    // with the 10 below the button and Layout's 15 footer: 2.5rem under it like the design .endrow
    marginBottom: 15,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: 10,
    zIndex: 12,
    pointerEvents: 'box-none',
  },
  viewHangupBtn: {
    marginBottom: 10,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'stretch',
    zIndex: 12,
    flexDirection: 'row',
    pointerEvents: 'box-none',
  },
  HangupBtn: {
    padding: 20,
  },
  IncomingBtnName: {
    paddingTop: 8,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 'normal',
  },
  smallAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    overflow: 'hidden',
    // design .callhead: 2rem above the face; under it 0.75rem and the column's 0.25rem gap
    marginTop: 32,
    marginBottom: 16,
  },
  partyName: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: 'bold',
  },
  // design .callhead.sm (under a page card): 1rem above, a 1.5rem name
  partyNamePage: {
    fontSize: 24,
    lineHeight: 30,
  },
  pageHead: {
    flexShrink: 0,
    paddingTop: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  // full width (the page's column centres its children), and the card gives
  // way first when the screen is short so the call buttons stay put
  Image_wrapperPage: {
    alignSelf: 'stretch',
    marginHorizontal: 0,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
  },
  partySub: {
    marginTop: 4,
    fontSize: 16,
    lineHeight: 24,
  },
  partyTimer: {
    marginTop: 8,
    fontSize: 16,
    lineHeight: 24,
  },
  // design .callhead .line: 0.875rem 600, 0.125rem 0.75rem padding
  lineTag: {
    alignSelf: 'center',
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 2,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  // design: 1rem 600 text, 0.25rem after the 1rem icon
  holdText: {
    flexShrink: 1,
    marginLeft: 4,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  // design .via: 1rem grey text, 0.25rem and the column's 0.25rem gap above, 0.25rem icon gap
  viaRow: {
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  // board call-more .faces: two 5rem faces, the second 1rem over the first
  // with a 3px ring in the page colour, 0.75rem and the 0.25rem gap above the name
  // (3 of the 16 are the ring's own)
  faces: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 13,
  },
  // board .faces: an 80 pt face, its 3 pt ring outside (86 pt box), next face 16 pt over it
  face: { marginRight: 0, borderWidth: 3 },
  faceNext: { marginLeft: -22 },
  // board .via.all: the text in the text colour, 600
  viaAll: { fontWeight: '600' },
  viaText: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
  },
  // full width: a row as wide as its words, plus this padding, was wider than
  // the page at a large font and cut its icon and its last letter
  holdRow: {
    alignSelf: 'stretch',
    marginTop: 8,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vContainer: {
    flex: 1,
    flexDirection: 'column',
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  // large font: name and buttons scroll, End / Answer / Decline stay below
  LargeScroll: { alignSelf: 'stretch', flex: 1 },
  LargeScrollIn: { flexGrow: 1, alignItems: 'center' },
  LargeGrow: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 'auto',
    alignSelf: 'stretch',
  },
  // 2 buttons in a row when a label is too wide for a quarter of it
  BtnFuncCalls__wide: { width: '50%' },
  LargeSheet: { maxHeight: '90%' },
})
const getWaitingCss = themed(t =>
  StyleSheet.create({
    Dim: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(255, 255, 255, 0.6)',
      zIndex: 102,
    },
    Sheet: {
      padding: 16,
      paddingTop: 24,
      paddingBottom: 32,
      borderTopLeftRadius: t.radiusLg,
      borderTopRightRadius: t.radiusLg,
      // design .sheet: card colour, 0 15px 35px 30% shadow
      backgroundColor: t.cardBg,
      shadowColor: 'black',
      shadowOpacity: 0.3,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 15 },
      elevation: 8,
    },
    Name: {
      color: t.text,
      fontSize: 20,
      lineHeight: 28,
      fontWeight: 'bold',
    },
    Sub: {
      marginTop: 4,
      marginBottom: 20,
      color: t.text3,
      fontSize: 14,
    },
    Primary: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: {
      color: t.onAccent,
      fontSize: 16,
      fontWeight: '600',
    },
    Outline: {
      height: 48,
      marginTop: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.lineStrong,
      borderRadius: t.btnRadius,
    },
    OutlineText: {
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
    Text: {
      height: 48,
      marginTop: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Decline: {
      color: t.missed,
      fontSize: 16,
      fontWeight: '600',
    },
  }),
)
export const backAction = () =>
  ctx.auth.phoneappliEnabled()
    ? ctx.nav.backToPageCallKeypad()
    : ctx.nav.backToPageCallRecents()

// render all the calls in App.tsx
// the avatars will be kept even if we navigate between views
@observer
export class RenderAllCalls extends Component {
  prevCallsLength = ctx.call.calls.length

  componentDidMount() {
    if (ctx.call.inPageCallManage && !ctx.call.calls.length) {
      backAction()
    }
  }
  componentDidUpdate = () => {
    const l = ctx.call.calls.length
    if (this.prevCallsLength && !l && !ctx.call.isRetryingCall) {
      backAction()
    }
    this.prevCallsLength = l
  }

  render() {
    // reading isRetryingCall renders again when the retry ends
    if (ctx.call.inPageCallManage && !ctx.call.calls.length) {
      void ctx.call.isRetryingCall
      return (
        // board call-connecting: Back chevron over the page, no bar line, words centred on the whole page (like the call page)
        <Layout
          noScroll
          noTitle
          backOverlay
          onBack={backAction}
          backLabel=''
          title={intl`Connecting…`}
          transparent
          // transparent drops the page colour: paint it here, else the keypad shows through (iPhone)
          style={{ backgroundColor: ctx.theme.t.bg }}
        >
          <View style={css.Wait}>
            <ActivityIndicator size='large' color={ctx.theme.t.action} />
            <RnText style={[css.WaitText, { color: ctx.theme.t.text2 }]}>
              {intl`Connecting…`}
            </RnText>
          </View>
        </Layout>
      )
    }
    return (
      <>
        {ctx.call.calls.map(c => (
          <PageCallManage key={c.id} call={c} />
        ))}
      </>
    )
  }
}

@observer
class PageCallManage extends Component<{
  call: Call
}> {
  componentDidMount() {
    // handle the case when app is killed and opened during a call with incoming call
    if (this.props.call.incoming) {
      this.onAppStateChange(AppState.currentState)
    }

    this.checkJavaPn()
    this.componentDidUpdate()
    this.appStateSubscription = AppState.addEventListener(
      'change',
      this.onAppStateChange,
    )
  }
  componentDidUpdate = () => {
    this.openJavaPnOnVisible()
  }
  componentWillUnmount = () => {
    ctx.call.onCallKeepAction()
    this.appStateSubscription?.remove()
    const { call: c } = this.props
    if (c.incoming) {
      return
    }

    if (ctx.call.ongoingCallId === c.id || ctx.call.displayingCallId === c.id) {
      ctx.call.prevDisplayingCallId = ''
    }
  }

  @observable private accessor showButtonsInVideoCall = true
  @action private toggleButtons = () => {
    this.showButtonsInVideoCall = !this.showButtonsInVideoCall
  }

  @observable private accessor hasJavaPn = true
  private checkJavaPn = async () => {
    // push off: the app itself may have opened the native screen
    const uuid0 = this.props.call.callkeepUuid
    if (
      !isAndroid ||
      !this.props.call.incoming ||
      (!ctx.auth.getCurrentAccount()?.pushNotificationEnabled &&
        !(uuid0 && (await BrekekeUtils.hasIncomingCallActivity(uuid0))))
    ) {
      runInAction(() => {
        this.hasJavaPn = false
      })
      return
    }
    // the PN may come slower than SIP web socket
    // we check if PN screen exists here in 5 seconds
    // must get callkeepUuid from object since it may be assigned lately
    for (let i = 0; i < 5; i++) {
      const uuid = this.props.call.callkeepUuid
      if (!uuid) {
        await waitTimeout(1000)
        continue
      }
      const r = await BrekekeUtils.hasIncomingCallActivity(uuid)
      console.log('hasIncomingCallActivity', r)
      if (r) {
        return
      }
      await waitTimeout(1000)
    }
    runInAction(() => {
      console.warn(
        `No incoming call activity for uuid=${this.props.call.callkeepUuid}`,
      )
      this.hasJavaPn = false
    })
  }
  private openJavaPnOnVisible = () => {
    const { call: c } = this.props

    // BUG-1225: don't auto-reorder this already-answered call to front if a
    // newer ringing call exists. Race: upsertCall sets displayingCallId=newCall,
    // then debounced updateCurrentCall reverts it ~500ms later, retriggering
    // this componentDidUpdate hook for the talking call — which would push the
    // ringing call's IncomingCallActivity to background. Only auto-reorders are
    // guarded; user-initiated Nav.goToPageCallManage / backToPageCallManage
    // still proceed via their own direct BrekekeUtils.onPageCallManage call.
    if (
      c.answered &&
      ctx.call.calls.some(o => o.id !== c.id && o.incoming && !o.answered)
    ) {
      return
    }

    if (
      this.hasJavaPn &&
      this.isVisible() &&
      c.callkeepUuid &&
      !c.transferring &&
      ctx.call.prevDisplayingCallId !== c.id
    ) {
      ctx.call.prevDisplayingCallId = c.id
      BrekekeUtils.onPageCallManage(c.callkeepUuid)
    }
  }

  private appStateSubscription?: NativeEventSubscription
  private onAppStateChange = (nextAppState: string) => {
    if (nextAppState === 'active') {
      const { call: c } = this.props
      if (
        this.hasJavaPn &&
        this.isVisible() &&
        c.callkeepUuid &&
        !c.transferring
      ) {
        ctx.call.inPageCallManage = undefined
      }
    }
  }

  private isVisible = () => {
    const { call: c } = this.props
    return ctx.call.inPageCallManage && ctx.call.displayingCallId === c.id
  }

  private isBtnHidden = (k: CallConfigKey) => {
    const {
      call: { callConfig },
    } = this.props
    if (callConfig?.[k]) {
      return callConfig[k] === 'false'
    }
    return ctx.auth.pbxConfig?.[`webphone.call.${k}`] === 'false'
  }

  private renderLayout = () => {
    const { call: c } = this.props
    const navChatDetail = () => {
      if (c.partyNumber.startsWith('uc')) {
        ctx.nav.goToPageChatGroupDetail({
          groupId: c.partyNumber.replace('uc', ''),
        })
      } else {
        ctx.nav.goToPageChatDetail({ buddy: c.partyNumber })
      }
    }
    return (
      <Layout
        compact={!c.transferring}
        // themed like the chat page's call icons (iconRights drew it black)
        // a ringing incoming call has only Decline / Answer (design incoming-full)
        navIcons={
          c.transferring || (c.incoming && !c.answered)
            ? []
            : [{ path: mdiChat, label: intl`Chat`, onPress: navChatDetail }]
        }
        // board call-weak: the Reconnecting line stands in for the offline banner
        noBanner={c.answered && isCallConnWeak()}
        noScroll
        noTitle
        // the video card sits right under the Back row (design call-video-full)
        // a page card has its own 8 over it
        noBottomGap={c.localVideoEnabled || this.hasPageCard()}
        // like the design, the call head starts at the top; with a held card the card sits under Back
        // a page card sits under the Back row (design call-page)
        backOverlay={
          !this.hasHeldCalls() && !c.localVideoEnabled && !this.hasPageCard()
        }
        onBack={
          c.transferring || (c.incoming && !c.answered) ? undefined : backAction
        }
        // the design draws no Back on a call: keep the way out, but only its chevron
        backLabel=''
        title={c.getDisplayName() || intl`Connecting…`}
        transparent
      >
        <View style={css.vContainer}>{this.renderCall()}</View>
      </Layout>
    )
  }
  private renderCall = () => {
    const { call: c } = this.props
    // render PageCallTransferAttend as a layer instead
    // so switching will not cause the avatar to reload
    const renderTransferring = () => (
      <View style={css.LoadingFullScreen}>
        <PageCallTransferAttend />
      </View>
    )
    if (this.hasJavaPn) {
      if (c.transferring) {
        return renderTransferring()
      }
      const t = ctx.theme.t
      const url = realAvatar(c.partyImageUrl)
      return (
        <View
          style={[
            css.LoadingFullScreen,
            { justifyContent: 'flex-start', backgroundColor: t.bg },
          ]}
        >
          {url ? (
            <View style={css.smallAvatar}>
              <SmartImage
                uri={url}
                name={c.getDisplayName()}
                style={{ flex: 1, aspectRatio: 1 }}
                incoming={c.incoming}
              />
            </View>
          ) : (
            <View style={css.styleTextBottom} />
          )}
          <RnText
            title
            center
            numberOfLines={3}
            style={[css.partyName, { color: t.text }]}
          >
            {c.getDisplayName()}
          </RnText>
          {!!c.partyNumber && c.partyNumber !== c.getDisplayName() && (
            <RnText center style={[css.partySub, { color: t.text3 }]}>
              {c.partyNumber}
            </RnText>
          )}
          <View style={css.WaitHand}>
            <ActivityIndicator size='large' color={t.action} />
            <RnText style={[css.WaitText, { color: t.text2 }]}>
              {intl`Opening the Android call screen…`}
            </RnText>
          </View>
        </View>
      )
    }
    const body = (
      <>
        {this.renderHeldCalls()}
        {c.localVideoEnabled && this.renderVideo()}
        {c.localVideoEnabled && c.answered ? (
          this.renderVideoName()
        ) : ctx.ai.captions[c.id] && !c.localVideoEnabled ? (
          <CallCaptions call={c} />
        ) : (
          this.renderAvatar()
        )}
        {this.renderBtns()}
      </>
    )
    return (
      <>
        {isLargeFont() && !c.localVideoEnabled ? (
          <ScrollView
            alwaysBounceVertical={false}
            style={css.LargeScroll}
            contentContainerStyle={css.LargeScrollIn}
          >
            {body}
          </ScrollView>
        ) : (
          body
        )}
        {/* board transfer-consult has no End: on Android it showed cut under the transfer layer */}
        {!c.transferring && this.renderHangupBtn()}
        {c.transferring ? renderTransferring() : this.renderWaiting()}
      </>
    )
  }

  private hasHeldCalls = () =>
    ctx.call.calls.some(_ => _.id !== this.props.call.id && _.answered)
  private renderHeldCalls = () => {
    const { call: c } = this.props
    const held = ctx.call.calls.filter(_ => _.id !== c.id && _.answered)
    if (!held.length) {
      return null
    }
    return (
      <View style={css.HeldCalls}>
        {held.map(h => (
          <HeldCallCard
            key={h.id}
            name={h.getDisplayName()}
            sub={intl`On hold · tap to swap`}
            // how long this caller has waited on hold (orange, like the design)
            since={h.heldAt || h.answeredAt}
            onPress={
              ctx.call.isAnyHoldLoading
                ? undefined
                : () => ctx.call.onSelectBackgroundCall(h)
            }
          />
        ))}
      </View>
    )
  }

  private renderWaiting = () => {
    const { call: c } = this.props
    const w = ctx.call.calls.find(
      _ => _.id !== c.id && _.incoming && !_.answered,
    )
    if (!w || !c.answered) {
      return null
    }
    const wcss = getWaitingCss()
    const name = w.getDisplayName()
    const answer = () => {
      w.answer()
      ctx.call.onSelectBackgroundCall(w)
    }
    // design multi-waiting: the sheet reaches the screen bottom; the page body leaves out
    // the home bar and Layout's 15 footer, so pull the dim down over both
    const bottom = initialWindowMetrics?.insets.bottom ?? 0
    return (
      <View style={[wcss.Dim, { bottom: -(bottom + 15) }]}>
        <ScrollView
          alwaysBounceVertical={false}
          style={[wcss.Sheet, isLargeFont() && css.LargeSheet]}
          contentContainerStyle={{ paddingBottom: sheetBottomPad(bottom) }}
        >
          <RnText center singleLine style={wcss.Name}>
            {name}
          </RnText>
          <RnText center style={wcss.Sub}>
            {w.partyNumber && w.partyNumber !== name
              ? `${w.partyNumber} · ${intl`Incoming call`}`
              : intl`Incoming call`}
          </RnText>
          <RnTouchableOpacity onPress={answer} style={[wcss.Primary, tall(48)]}>
            <RnText style={wcss.PrimaryText}>{intl`Hold and answer`}</RnText>
          </RnTouchableOpacity>
          <RnTouchableOpacity
            onPress={() => {
              c.hangupWithUnhold()
              answer()
            }}
            style={[wcss.Outline, tall(48)]}
          >
            <RnText style={wcss.OutlineText}>{intl`End and answer`}</RnText>
          </RnTouchableOpacity>
          <RnTouchableOpacity
            onPress={w.hangupWithUnhold}
            style={[wcss.Text, tall(48)]}
          >
            <RnText style={wcss.Decline}>{intl`Decline`}</RnText>
          </RnTouchableOpacity>
        </ScrollView>
      </View>
    )
  }

  private renderVideo = () => {
    const { call: c } = this.props
    const full = !this.showButtonsInVideoCall
    const t = ctx.theme.t
    // design call-video-ringing / call-video-ringout: until they answer,
    // the card holds their face and "Video call" (in or out)
    if (!c.answered) {
      const url = realAvatar(c.partyImageUrl)
      return (
        <View
          style={[
            css.Video,
            css.VideoRing,
            { borderRadius: t.radiusLg, backgroundColor: t.surface },
            this.hasHeldCalls() && { marginTop: 12 },
          ]}
        >
          {!!url && (
            <View style={[css.smallAvatar, css.VideoRingFace]}>
              <SmartImage
                uri={url}
                name={c.getDisplayName()}
                style={{ flex: 1, aspectRatio: 1 }}
                incoming
              />
            </View>
          )}
          <View style={css.VideoRingTag}>
            <RnIcon
              path={mdiVideo}
              color={t.action}
              size={20}
              style={css.VideoRingIcon}
            />
            <RnText style={[css.VideoRingText, { color: t.text2 }]}>
              {intl`Video call`}
            </RnText>
          </View>
        </View>
      )
    }
    const remote = checkMutedRemoteUser(
      c.remoteUserOptionsTable?.[c.videoStreamActive?.user ?? '']?.muted,
    )
      ? c.videoStreamActive?.remoteStreamObject
      : null
    return (
      <View
        style={[
          css.Video,
          { borderRadius: ctx.theme.t.radiusLg },
          this.hasHeldCalls() && { marginTop: 12 },
          full && { marginBottom: 16 },
        ]}
      >
        <VideoPlayer sourceObject={remote} zOrder={0} />
        {(!remote || c.holding) && (
          // design call-video-theirs-off: their initials and "Camera off";
          // design call-video-held: the same layer covers the paused video while on hold
          <View
            style={[StyleSheet.absoluteFill, css.VideoOff]}
            pointerEvents='none'
          >
            <View style={css.VideoOffAv}>
              <RnText style={css.VideoOffAvText}>
                {monogram(c.getDisplayName() || '')}
              </RnText>
            </View>
            <View style={css.VideoRingTag}>
              <RnIcon
                path={c.holding ? mdiPause : mdiVideoOff}
                color={c.holding ? ctx.theme.t.warn : '#fff'}
                size={20}
                style={css.VideoRingIcon}
              />
              <RnText style={css.VideoOffText}>
                {c.holding ? intl`On hold: video paused` : intl`Camera off`}
              </RnText>
            </View>
          </View>
        )}
        <RnTouchableOpacity
          onPress={this.toggleButtons}
          activeOpacity={1}
          testID='video-tap-layer'
          style={StyleSheet.absoluteFill}
        />
        <View style={css.VideoTag} pointerEvents='none'>
          <RnText style={css.VideoTagName} numberOfLines={1}>
            {c.getDisplayName()}
          </RnText>
          {full && c.answered && (
            <Duration style={css.VideoTagTime}>{c.answeredAt}</Duration>
          )}
        </View>
        <CallVideosCarousel call={c} />
      </View>
    )
  }

  private renderVideoName = () => {
    const { call: c } = this.props
    if (!this.showButtonsInVideoCall) {
      return null
    }
    const t = ctx.theme.t
    return (
      <View style={css.VideoMini}>
        <RnText
          numberOfLines={1}
          style={[css.VideoMiniName, { color: t.text }]}
        >
          {c.getDisplayName()}
        </RnText>
        {c.holding ? (
          // design call-video-held: '⏸ On hold 0:42' in the warn colour
          <View style={css.VideoMiniHold}>
            <Svg height={16} viewBox='0 0 24 24' width={16}>
              <Path d={mdiPause} fill={t.warn} />
            </Svg>
            <RnText
              style={[
                css.VideoMiniTime,
                css.VideoMiniHoldText,
                { color: t.warn },
              ]}
            >
              {intl`On hold`}
            </RnText>
            {!!c.heldAt && (
              <Duration
                style={[
                  css.VideoMiniTime,
                  css.VideoMiniHoldText,
                  { color: t.warn },
                ]}
              >
                {c.heldAt}
              </Duration>
            )}
          </View>
        ) : (
          <Duration style={[css.VideoMiniTime, { color: t.text2 }]}>
            {c.answeredAt}
          </Duration>
        )}
      </View>
    )
  }

  // the caller picture the call head shows now (talking picture once answered)
  private shownPicture = () => {
    const c = this.props.call
    const ringingUrl = realAvatar(c.partyImageUrl || ctx.call.ucPhotoOf(c))
    const talkingUrl = realAvatar(c.talkingImageUrl || ctx.call.ucPhotoOf(c))
    return (c.answered && talkingUrl) || ringingUrl || ''
  }
  private hasPageCard = () => {
    const c = this.props.call
    // captions take the card's place (design ai-cc-empty): no card, the head goes in the Back row
    return (
      !c.localVideoEnabled &&
      !ctx.ai.captions[c.id] &&
      isPagePicture(
        this.shownPicture(),
        c.incoming,
        ctx.auth.phoneappliEnabled(),
      )
    )
  }

  private renderAvatar = () => {
    const { call: c } = this.props
    const incoming = c.incoming && !c.answered
    const lineValue = c.line?.split('/')[0].trim()
    const lineLabel = ctx.auth.resourceLines?.find(
      l => l.value === lineValue,
    )?.key
    const isLarge = !!(c.partyImageSize && c.partyImageSize === 'large')
    // a person with no photo shows no picture, like the design (the UC server
    // sends its grey 'no image' person for every user without one)
    // the UC photo straight away: the store fills partyImageUrl in a getter,
    // which drew the page ~0.5 s with no face first (iPhone)
    const ucPhoto = ctx.call.ucPhotoOf(c)
    const talkingRaw = c.talkingImageUrl || ucPhoto
    const ringingRaw = c.partyImageUrl || ucPhoto
    const talkingUrl = realAvatar(talkingRaw)
    const ringingUrl = realAvatar(ringingRaw)
    // board call-more all3: after 'Talk with all 3' both faces show over the name
    const all3 = !!c.joined && c.answered && !c.localVideoEnabled
    const joinedName = getPbxName({ partyNumber: c.joined }) || c.joined || ''
    const shownUrl = (c.answered && talkingUrl) || ringingUrl || ''
    // board call-photo-loading: while the UC photo check is out the face's
    // room stays (light disc), so the name does not jump when the photo comes
    const photoPending =
      !shownUrl &&
      [c.answered ? talkingRaw : '', ringingRaw].some(u => avatarPending(u))
    const isShowAvatar =
      !all3 && !!(shownUrl || photoPending) && !c.localVideoEnabled
    const styleBigAvatar = c.localVideoEnabled
      ? { flex: 1, maxHeight: height / 2 - 20 }
      : { flex: 1 }
    const styleViewAvatar = isLarge ? styleBigAvatar : css.smallAvatar
    const t = ctx.theme.t
    const textColor = { color: t.text }
    const subColor = (color: string) => ({ color })
    // design incoming-page / call-page: a picture that is a web page shows in a card
    const isPage =
      isShowAvatar &&
      isPagePicture(
        this.shownPicture(),
        c.incoming,
        ctx.auth.phoneappliEnabled(),
      )
    return (
      <View
        style={[
          !c.localVideoEnabled && css.Image_wrapper,
          isPage && css.Image_wrapperPage,
          // video: the name block keeps its height (a held call's card above it
          // squeezed it, so the timer ran into the buttons)
          c.localVideoEnabled
            ? { flexGrow: 1, flexBasis: 'auto' }
            : isLargeFont()
              ? css.LargeGrow
              : { flex: 1 },
        ]}
      >
        {isPage && (
          <CallPageCard
            key={`${c.answered ? 'talking' : 'ringing'}-${this.shownPicture()}`}
            uri={this.shownPicture()}
            incoming={c.incoming}
            urlInfo={c.answered ? c.urlInfo : undefined}
          />
        )}
        <View
          style={
            isShowAvatar && !isPage
              ? styleViewAvatar
              : { height: 0, opacity: 0 }
          }
        >
          {/* one image for ringing and talking: the same photo is not loaded again on answer */}
          {!isPage && !!shownUrl && (
            <SmartImage
              key={`photo-${shownUrl}`}
              uri={shownUrl}
              name={c.getDisplayName()}
              style={{ flex: 1, aspectRatio: 1 }}
              incoming={c.incoming}
              urlInfo={c.answered ? c.urlInfo : undefined}
            />
          )}
          {!isPage && !shownUrl && (
            <View
              style={{ flex: 1, aspectRatio: 1, backgroundColor: t.surface }}
            />
          )}
        </View>
        <View
          style={
            !isShowAvatar ? css.styleTextBottom : isPage ? css.pageHead : {}
          }
        >
          {all3 && (
            <View style={css.faces}>
              <PeerAvatar
                name={c.getDisplayName()}
                // a caller picture that is a web page is no face (iPhone)
                avatar={bannerPhoto(talkingUrl || ringingUrl)}
                size={86}
                style={{ ...css.face, borderColor: t.bg }}
              />
              <PeerAvatar
                name={joinedName}
                avatar={ctx.contact.getUcUserById(c.joined)?.avatar}
                size={86}
                style={{ ...css.face, ...css.faceNext, borderColor: t.bg }}
              />
            </View>
          )}
          {c.incoming && !!lineValue && !c.passedBy && (
            <RnText
              style={[
                css.lineTag,
                {
                  color: t.action,
                  backgroundColor: t.accentWeak,
                  borderRadius: t.btnRadius,
                },
              ]}
            >
              {lineLabel || lineValue}
            </RnText>
          )}
          <RnText
            title
            center
            numberOfLines={isPage ? 2 : 3}
            style={[css.partyName, isPage && css.partyNamePage, textColor]}
          >
            {`${c.getDisplayName()}`}
          </RnText>
          {/* board transfer-all3: 'With … · 3 on the line' takes the number line's place */}
          {!all3 && !!c.partyNumber && c.partyNumber !== c.getDisplayName() && (
            <RnText center style={[css.partySub, subColor(t.text3)]}>
              {c.partyNumber}
            </RnText>
          )}
          {/* board incoming-passed: who passed the call on, while it rings */}
          {c.incoming && !c.answered && !!c.passedBy && (
            <View style={css.viaRow}>
              <Svg height={16} viewBox='0 0 24 24' width={16}>
                <Path d={mdiPhoneForward} fill={t.text2} />
              </Svg>
              <RnText style={[css.viaText, subColor(t.text2)]}>
                {intl`Passed on by ${c.passedBy}`}
              </RnText>
            </View>
          )}
          {all3 && (
            <View style={css.viaRow}>
              <Svg height={16} viewBox='0 0 24 24' width={16}>
                <Path d={mdiAccountPlus} fill={t.action} />
              </Svg>
              <RnText style={[css.viaText, css.viaAll, textColor]}>
                {intl`With ${joinedName} · 3 on the line`}
              </RnText>
            </View>
          )}
          {c.answered && !c.holding && (
            <Duration center style={[css.partyTimer, subColor(t.text2)]}>
              {c.answeredAt}
            </Duration>
          )}
          {c.answered && isCallConnWeak() && (
            <View style={css.holdRow}>
              <Svg height={16} viewBox='0 0 24 24' width={16}>
                <Path d={mdiCloudOffOutline} fill={t.warn} />
              </Svg>
              <RnText style={[css.holdText, textColor]}>
                {intl`Reconnecting… the call stays on`}
              </RnText>
            </View>
          )}
          {c.answered && c.holding && (
            <View style={css.holdRow}>
              <Svg height={16} viewBox='0 0 24 24' width={16}>
                <Path d={mdiPause} fill={t.warn} />
              </Svg>
              <RnText style={[css.holdText, textColor]}>{intl`On hold`}</RnText>
              {!!c.heldAt && (
                <Duration style={[css.holdText, textColor]}>
                  {c.heldAt}
                </Duration>
              )}
            </View>
          )}
          {/* design callhead: the status line (timer, on hold, reconnecting) sits above the Captions pill */}
          {c.answered && ctx.ai.canCaption && !c.localVideoEnabled && (
            <CaptionsButton call={c} />
          )}
          {/* board incoming-passed: the Passed on by line stands in for it */}
          {incoming && !c.passedBy && (
            <RnText center style={[css.partyTimer, subColor(t.text2)]}>
              {intl`Incoming call`}
            </RnText>
          )}
          {!c.incoming && !c.answered && (
            <RnText center style={[css.partyTimer, subColor(t.text2)]}>
              {intl`Calling…`}
            </RnText>
          )}
        </View>
      </View>
    )
  }

  private renderBtns = () => {
    const { call: c } = this.props
    if (c.localVideoEnabled && !this.showButtonsInVideoCall) {
      return null
    }
    const t = ctx.theme.t
    const btnText = t.text2
    const btn = (active: boolean) => ({
      styleContainer: [
        css.BtnFuncCalls,
        fontState.scale >= maxScale.callButton && css.BtnFuncCalls__wide,
      ],
      nameMaxScale: isLargeFont() ? maxScale.callButton : undefined,
      style: css.BtnFuncCalls_Btn,
      size: 28,
      noborder: true,
      bgcolor: active ? t.accent : t.surface,
      color: active ? t.onAccent : t.text,
      textcolor: active ? t.text : btnText,
      nameStyle: {
        ...css.BtnFuncCalls_Name,
        fontWeight: active ? ('600' as const) : ('normal' as const),
      },
    })
    const isHideButtons =
      (c.incoming || (!c.withSDPControls && isWeb)) && !c.answered
    return (
      <View
        style={{
          marginTop: isHideButtons ? 30 : 0,
          zIndex: 100,
        }}
      >
        {/* 2 less under the Captions chip: the board's 16 over it, not clipped */}
        <View
          style={{
            paddingTop:
              c.answered && ctx.ai.canCaption && !c.localVideoEnabled ? 8 : 10,
          }}
        />
        <View style={[css.Btns_Inner, isHideButtons && css.Btns_Hidden]}>
          {!this.isBtnHidden('hold') && (
            <ButtonIcon
              {...btn(c.holding)}
              disabled={!c.answered}
              name={c.holding ? intl`Resume` : intl`Hold`}
              onPress={() => toggleHoldWithToast(c)}
              path={mdiPause}
              loading={c.rqLoadings['hold']}
              msLoading={defaultTimeout}
            />
          )}
          {!this.isBtnHidden('transfer') && (
            <ButtonIcon
              {...btn(false)}
              disabled={!c.answered}
              name={intl`Transfer`}
              onPress={ctx.nav.goToPageCallTransferChooseUser}
              path={mdiPhoneForward}
            />
          )}
          {!this.isBtnHidden('mute') && (
            <ButtonIcon
              {...btn(c.muted)}
              disabled={!c.answered}
              name={intl`Mute`}
              onPress={() => c.toggleMuted()}
              path={mdiMicrophoneOff}
            />
          )}
          {!this.isBtnHidden('dtmf') && (
            <ButtonIcon
              {...btn(false)}
              disabled={!(c.withSDPControls || c.answered)}
              name={intl`Keypad`}
              onPress={ctx.nav.goToPageCallDtmfKeypad}
              path={mdiDialpad}
            />
          )}
          {!isWeb && !this.isBtnHidden('speaker') && (
            <ButtonIcon
              {...btn(ctx.call.isLoudSpeakerEnabled)}
              disabled={c.sessionStatus === 'dialing'}
              name={intl`Speaker`}
              onPress={ctx.call.toggleLoudSpeaker}
              path={mdiVolumeHigh}
            />
          )}
          {!this.isBtnHidden('park') && (
            <ButtonIcon
              {...btn(false)}
              disabled={!c.answered}
              name={intl`Park`}
              onPress={ctx.nav.goToPageCallParksOngoing}
              path={mdiAlphaPCircle}
            />
          )}
          {!this.isBtnHidden('record') && (
            <ButtonIcon
              {...btn(c.recording && !c.rqLoadings['record'])}
              disabled={!c.answered}
              name={intl`Record`}
              onPress={c.toggleRecording}
              path={mdiRecordCircle}
              loading={c.rqLoadings['record']}
            />
          )}
          {!this.isBtnHidden('video') && (
            <ButtonIcon
              {...btn(c.answered && c.localVideoEnabled && !c.mutedVideo)}
              disabled={!c.answered}
              name={intl`Video`}
              onPress={c.toggleVideo}
              path={mdiVideo}
            />
          )}
        </View>
        <View style={{ paddingBottom: 4 }} />
      </View>
    )
  }

  private renderHangupBtn = () => {
    const { call: c } = this.props
    const incoming = c.incoming && !c.answered
    const isLarge = !!(c.partyImageSize && c.partyImageSize === 'large')
    const isHangupBtnHidden = incoming && this.isBtnHidden('hangup')
    const t = ctx.theme.t
    const labelColor = t.text2
    // not the safe-area context as a class context: with the mobx decorators it broke the module at app start
    const bottom = initialWindowMetrics?.insets.bottom ?? 0
    return (
      <View
        style={[
          css.viewHangupBtns,
          // board call-page: 36 from the last button label to End (grid bottom 32)
          // (Android draws the two button rows 2 pt tighter than the board, so 2 more there)
          {
            marginTop:
              (isLarge ? 10 : 8) +
              (incoming ? 0 : Platform.OS === 'android' ? 11 : 9),
          },
          // design .ring 3rem under Decline / Answer and their labels, .endrow 2.5rem under End;
          // minus viewHangupBtn 10 and Layout's 15 footer
          { marginBottom: callEndGap(incoming ? 49 : 40, bottom) - 25 },
        ]}
      >
        <View style={css.viewHangupBtn}>
          {incoming && this.isVisible() && <IncomingItemWithTimer />}
          {!isHangupBtnHidden && (
            <ButtonIcon
              bgcolor={t.missed}
              color='white'
              label={incoming ? intl`Decline` : intl`End call`}
              name={incoming ? intl`Decline` : undefined}
              nameStyle={css.IncomingBtnName}
              nameMaxScale={isLargeFont() ? maxScale.callButton : undefined}
              noborder
              onPress={c.hangupWithUnhold}
              path={mdiPhoneHangup}
              size={32}
              style={css.HangupBtn}
              textcolor={labelColor}
            />
          )}
          {/* design .ring: the two buttons sit 163 px apart (space-around in 390 - 2 x 32) */}
          {incoming && <View style={{ width: isHangupBtnHidden ? 0 : 73 }} />}
          {incoming && (
            <ButtonIcon
              bgcolor={answerGreen}
              color='white'
              name={intl`Answer`}
              nameStyle={css.IncomingBtnName}
              nameMaxScale={isLargeFont() ? maxScale.callButton : undefined}
              noborder
              onPress={() => c.answer({ ignoreNav: true })}
              path={c.localVideoEnabled ? mdiVideo : mdiPhone}
              size={32}
              style={css.HangupBtn}
              textcolor={labelColor}
            />
          )}
        </View>
      </View>
    )
  }

  render() {
    return (
      <BrekekeGradient
        bg={ctx.theme.t.bg}
        style={this.isVisible() ? undefined : css.hidden}
      >
        <ThemeTexture />
        {this.renderLayout()}
        <AiModelSheet />
      </BrekekeGradient>
    )
  }
}
