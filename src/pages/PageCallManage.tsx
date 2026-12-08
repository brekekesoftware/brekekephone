import { action, observable, runInAction } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'
import type { NativeEventSubscription } from 'react-native'
import {
  ActivityIndicator,
  AppState,
  Dimensions,
  StyleSheet,
  View,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'

import {
  mdiAlphaPCircle,
  mdiChat,
  mdiDialpad,
  mdiMicrophoneOff,
  mdiPause,
  mdiPhone,
  mdiPhoneForward,
  mdiPhoneHangup,
  mdiRecordCircle,
  mdiVideo,
  mdiVolumeHigh,
} from '#/assets/icons'
import { BrekekeGradient } from '#/components/BrekekeGradient'
import { ButtonIcon } from '#/components/ButtonIcon'
import { IncomingItemWithTimer } from '#/components/CallNotify'
import { CallVideosCarousel } from '#/components/CallVideosCarousel'
import { FieldButton } from '#/components/FieldButton'
import { Layout } from '#/components/Layout'
import { RnTouchableOpacity } from '#/components/Rn'
import { RnText } from '#/components/RnText'
import { SmartImage } from '#/components/SmartImage'
import { VideoPlayer } from '#/components/VideoPlayer'
import { defaultTimeout, isAndroid, isWeb } from '#/config'
import { PageCallTransferAttend } from '#/pages/PageCallTransferAttend'
import type { Call, CallConfigKey } from '#/stores/Call'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { Duration } from '#/stores/timerStore'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { checkMutedRemoteUser } from '#/utils/checkMutedRemoteUser'
import { waitTimeout } from '#/utils/waitTimeout'

const { width, height } = Dimensions.get('window')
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
    position: 'absolute',
    top: 40, // header compact height
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'black',
  },
  Video_Space: {
    flex: 1,
    alignSelf: 'stretch',
  },
  BtnFuncCalls: {
    width: '25%',
    marginHorizontal: 0,
    marginBottom: 16,
  },
  BtnFuncCalls_Btn: {
    padding: 20,
  },
  Btns_Hidden: {
    opacity: 0,
  },
  Btns_Inner: {
    flexDirection: 'row',
    alignSelf: 'center',
    width,
    maxWidth: 420,
    paddingHorizontal: 8,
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
  labelStyle: {
    paddingRight: 50,
  },
  Image_wrapper: {
    marginHorizontal: 15,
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
  styleTextBottom: {
    marginTop: 60,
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
    marginBottom: 24,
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
    padding: 22,
  },
  smallAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    overflow: 'hidden',
    marginTop: 40,
    marginBottom: 16,
  },
  partyName: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: 'bold',
  },
  partySub: {
    marginTop: 6,
  },
  holdRow: {
    marginTop: 8,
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
  vContainerVideo: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    flexDirection: 'column',
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
})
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
    if (this.prevCallsLength && !l) {
      backAction()
    }
    this.prevCallsLength = l
  }

  render() {
    if (ctx.call.inPageCallManage && !ctx.call.calls.length) {
      return (
        <Layout
          compact
          noScroll
          onBack={backAction}
          title={intl`Connecting...`}
        />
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
    this.hideButtonsIfVideo()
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
  private alreadySetShowButtonsInVideoCall = false
  @action private toggleButtons = () => {
    this.showButtonsInVideoCall = !this.showButtonsInVideoCall
  }
  @action private hideButtonsIfVideo = () => {
    if (
      !ctx.call.inPageCallManage?.isFromCallBar &&
      !this.alreadySetShowButtonsInVideoCall &&
      this.props.call.remoteVideoEnabled
    ) {
      this.showButtonsInVideoCall = false
      this.alreadySetShowButtonsInVideoCall = true
    }
  }

  @observable private accessor hasJavaPn = true
  private checkJavaPn = async () => {
    if (
      !isAndroid ||
      !this.props.call.incoming ||
      !ctx.auth.getCurrentAccount()?.pushNotificationEnabled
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
        compact
        dropdown={
          c.localVideoEnabled && !c.transferring
            ? [
                {
                  label: this.showButtonsInVideoCall
                    ? intl`Hide call menu buttons`
                    : intl`Show call menu buttons`,
                  onPress: this.toggleButtons,
                },
              ]
            : undefined
        }
        iconRights={!c.transferring ? [mdiChat] : []}
        iconRightFuncs={[() => navChatDetail()]}
        noScroll
        onBack={backAction}
        title={c.getDisplayName() || intl`Connecting...`}
        transparent={!c.transferring}
      >
        <View
          style={
            this.props.call.localVideoEnabled || c.localVideoEnabled
              ? css.vContainerVideo
              : css.vContainer
          }
        >
          {this.renderCall()}
        </View>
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
      return (
        <View style={css.LoadingFullScreen}>
          <ActivityIndicator size='large' color='black' />
        </View>
      )
    }
    return (
      <>
        {c.localVideoEnabled && this.renderVideo()}
        {this.renderAvatar()}
        {this.renderBtns()}
        {c.localVideoEnabled && <View style={{ flex: 1 }} />}
        {this.renderHangupBtn()}
        {c.transferring ? renderTransferring() : null}
      </>
    )
  }

  private renderVideo = () => {
    const { call: c } = this.props
    return (
      <>
        <View style={css.Video_Space} />
        <View style={[css.Video]}>
          <VideoPlayer
            sourceObject={
              checkMutedRemoteUser(
                c.remoteUserOptionsTable?.[c.videoStreamActive?.user ?? '']
                  ?.muted,
              )
                ? c.videoStreamActive?.remoteStreamObject
                : null
            }
            zOrder={0}
          />
        </View>
        <CallVideosCarousel
          call={c}
          showButtonsInVideoCall={this.showButtonsInVideoCall}
          onButtonsInVideo={this.toggleButtons}
        />
        <RnTouchableOpacity
          onPress={this.toggleButtons}
          activeOpacity={0}
          style={[StyleSheet.absoluteFill, { zIndex: 10 }]}
        />
      </>
    )
  }

  private renderAvatar = () => {
    const { call: c } = this.props
    const incoming = c.incoming && !c.answered
    const isLarge = !!(c.partyImageSize && c.partyImageSize === 'large')
    const isShowAvatar =
      (c.partyImageUrl || c.talkingImageUrl) && !c.localVideoEnabled
    const styleBigAvatar = c.localVideoEnabled
      ? { flex: 1, maxHeight: height / 2 - 20 }
      : { flex: 1 }
    const styleViewAvatar = isLarge ? styleBigAvatar : css.smallAvatar
    const t = ctx.theme.t
    const textColor = {
      color: c.localVideoEnabled ? 'white' : t.text,
    }
    const subColor = (color: string) => ({
      color: c.localVideoEnabled ? 'white' : color,
    })
    return (
      <View style={[!c.localVideoEnabled && css.Image_wrapper, { flex: 1 }]}>
        <View
          style={isShowAvatar ? styleViewAvatar : { height: 0, opacity: 0 }}
        >
          {c.answered && (
            <SmartImage
              key={`talking-${c.talkingImageUrl}`}
              uri={`${c.talkingImageUrl}`}
              style={{ flex: 1, aspectRatio: 1 }}
              incoming={c.incoming}
              urlInfo={c.urlInfo}
            />
          )}
          {!c.answered && (
            <SmartImage
              key={`ringing-${c.partyImageUrl}`}
              uri={`${c.partyImageUrl}`}
              style={{ flex: 1, aspectRatio: 1 }}
              incoming={c.incoming}
            />
          )}
        </View>
        <View style={!isShowAvatar ? css.styleTextBottom : {}}>
          <RnText
            title
            center
            numberOfLines={2}
            style={[css.partyName, textColor]}
          >
            {`${c.getDisplayName()}`}
          </RnText>
          {!!c.partyNumber && c.partyNumber !== c.getDisplayName() && (
            <RnText center style={[css.partySub, subColor(t.text3)]}>
              {c.partyNumber}
            </RnText>
          )}
          {c.answered && !c.holding && (
            <Duration center style={[css.partySub, subColor(t.text2)]}>
              {c.answeredAt}
            </Duration>
          )}
          {c.answered && c.holding && (
            <View style={css.holdRow}>
              <Svg height={16} viewBox='0 0 24 24' width={16}>
                <Path d={mdiPause} fill={t.warn} />
              </Svg>
              <RnText bold style={[{ marginLeft: 6 }, textColor]}>
                {intl`On hold`}
              </RnText>
            </View>
          )}
          {incoming && (
            <RnText center style={[css.partySub, subColor(t.text2)]}>
              {intl`Incoming call`}
            </RnText>
          )}
        </View>
      </View>
    )
  }

  private renderBtns = () => {
    const { call: c } = this.props
    const n = ctx.call.calls.filter(_ => _.id !== c.id).length
    if (c.localVideoEnabled && !this.showButtonsInVideoCall) {
      return null
    }
    const Container = c.localVideoEnabled ? RnTouchableOpacity : View
    const t = ctx.theme.t
    const btnText = c.localVideoEnabled ? 'white' : t.text2
    const btn = (active: boolean) => ({
      styleContainer: css.BtnFuncCalls,
      style: css.BtnFuncCalls_Btn,
      size: 24,
      noborder: true,
      bgcolor: active ? t.action : t.surface,
      color: active ? t.onAccent : t.text,
      textcolor: active && !c.localVideoEnabled ? t.text : btnText,
      nameBold: active,
    })
    const isHideButtons =
      (c.incoming || (!c.withSDPControls && isWeb)) && !c.answered
    return (
      <Container
        onPress={c.localVideoEnabled ? this.toggleButtons : undefined}
        style={{
          marginTop: isHideButtons ? 30 : 0,
          zIndex: 100,
        }}
      >
        {n > 0 && (
          <FieldButton
            label={intl`BACKGROUND CALLS`}
            onCreateBtnPress={ctx.nav.goToPageCallBackgrounds}
            textInputStyle={css.labelStyle}
            disabled={ctx.call.isAnyHoldLoading}
            value={
              n > 1
                ? intl`${n} other calls are in background`
                : intl`${n} other call is in background`
            }
          />
        )}
        <View style={{ paddingTop: 10 }} />
        <View style={[css.Btns_Inner, isHideButtons && css.Btns_Hidden]}>
          {!this.isBtnHidden('hold') && (
            <ButtonIcon
              {...btn(c.holding)}
              disabled={!c.answered}
              name={c.holding ? intl`Resume` : intl`Hold`}
              onPress={c.toggleHoldWithCheck}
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
              {...btn(c.recording)}
              disabled={!c.answered}
              name={intl`Record`}
              onPress={c.toggleRecording}
              path={mdiRecordCircle}
              loading={c.rqLoadings['record']}
            />
          )}
          {!this.isBtnHidden('video') && (
            <ButtonIcon
              {...btn(c.localVideoEnabled && !c.mutedVideo)}
              disabled={!c.answered}
              name={intl`Video`}
              onPress={c.toggleVideo}
              path={mdiVideo}
            />
          )}
        </View>
        <View style={{ paddingBottom: 10 }} />
      </Container>
    )
  }

  private renderHangupBtn = () => {
    const { call: c } = this.props
    const incoming = c.incoming && !c.answered
    const isLarge = !!(c.partyImageSize && c.partyImageSize === 'large')
    const isHangupBtnHidden =
      (incoming && this.isBtnHidden('hangup')) ||
      (!this.showButtonsInVideoCall && c.answered)
    const t = ctx.theme.t
    const labelColor = c.localVideoEnabled ? 'white' : t.text2
    return (
      <View style={[css.viewHangupBtns, { marginTop: isLarge ? 10 : 8 }]}>
        <View style={css.viewHangupBtn}>
          {incoming && this.isVisible() && <IncomingItemWithTimer />}
          {!isHangupBtnHidden && (
            <ButtonIcon
              bgcolor={t.missed}
              color='white'
              name={incoming ? intl`Decline` : undefined}
              noborder
              onPress={c.hangupWithUnhold}
              path={mdiPhoneHangup}
              size={28}
              style={css.HangupBtn}
              textcolor={labelColor}
            />
          )}
          {incoming && <View style={{ width: isHangupBtnHidden ? 0 : 80 }} />}
          {incoming && (
            <ButtonIcon
              bgcolor={answerGreen}
              color='white'
              name={intl`Answer`}
              noborder
              onPress={() => c.answer({ ignoreNav: true })}
              path={mdiPhone}
              size={28}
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
        white={this.props.call.localVideoEnabled}
        bg={ctx.theme.t.bg}
        style={this.isVisible() ? undefined : css.hidden}
      >
        {this.renderLayout()}
      </BrekekeGradient>
    )
  }
}
