import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component, Fragment } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiPhone, mdiPhoneHangup } from '#/assets/icons'
import { ButtonIcon } from '#/components/ButtonIcon'
import { IncomingItem } from '#/components/CallVoicesUI'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { SmartImage } from '#/components/SmartImage'
import { isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { BackgroundTimer } from '#/utils/BackgroundTimer'

const css = StyleSheet.create({
  Notify: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 8,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 8,
    borderRadius: 16,
    shadowColor: 'black',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  Notify_Avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    marginRight: 12,
  },
  Notify_Info: {
    flex: 1,
  },
  Notify_Btn: {
    padding: 12,
  },
})
const answerGreen = 'hsl(145, 60%, 38%)'

@observer
export class DidMountTimer extends Component<any> {
  private didMountTimer = 0
  @observable accessor didMount = false
  componentDidMount() {
    this.didMountTimer = BackgroundTimer.setTimeout(
      action(() => {
        this.didMountTimer = 0
        this.didMount = true
      }),
      1000,
    )
  }
  componentWillUnmount = () => {
    if (this.didMountTimer) {
      BackgroundTimer.clearTimeout(this.didMountTimer)
    }
  }
  render() {
    return this.didMount ? this.props.children : null
  }
}

export const CallNotify = observer(() => {
  // try trigger observer?
  void Object.keys(ctx.call.callkeepMap)
  void ctx.call.calls.map(_ => _.callkeepUuid)
  const c = ctx.call.getCallInNotify()
  // do not show notify if in page call manage
  if (ctx.call.inPageCallManage || !c) {
    return null
  }
  const k = ctx.call.callkeepMap[c.callkeepUuid]
  const Wrapper =
    k?.hasAction ||
    isWeb ||
    !ctx.auth.getCurrentAccount()?.pushNotificationEnabled
      ? Fragment
      : DidMountTimer
  const configure = ctx.auth.pbxConfig
  const hideHangup =
    c.incoming && configure?.['webphone.call.hangup'] === 'false'
  const t = ctx.theme.t
  const n = ctx.call.calls.filter(
    _ => _.incoming && !_.answered && _.id !== c.id,
  ).length

  return (
    <Wrapper>
      {ctx.call.shouldRingInNotify() && <IncomingItem />}
      <RnTouchableOpacity
        style={[css.Notify, { backgroundColor: t.surface }]}
        onPress={() => ctx.nav.goToPageCallManage()}
      >
        {!!c.partyImageUrl && (
          <View style={css.Notify_Avatar}>
            <SmartImage
              uri={c.partyImageUrl}
              style={{ flex: 1, aspectRatio: 1 }}
              incoming={c.incoming}
            />
          </View>
        )}
        <View style={css.Notify_Info}>
          <RnText bold numberOfLines={1} style={{ color: t.text }}>
            {c.getDisplayName()}
          </RnText>
          <RnText style={{ color: t.text2 }}>
            {intl`Incoming call`}
            {n > 0 ? ' (' + intl`${n} in background` + ')' : ''}
          </RnText>
        </View>
        {!hideHangup && (
          <ButtonIcon
            bgcolor={t.missed}
            color='white'
            noborder
            onPress={c.hangupWithUnhold}
            path={mdiPhoneHangup}
            size={20}
            style={css.Notify_Btn}
          />
        )}
        <ButtonIcon
          bgcolor={answerGreen}
          color='white'
          noborder
          onPress={() => {
            c.answer()
            if (ctx.call.calls.some(_ => _.answered && _.id !== c.id)) {
              ctx.call.onSelectBackgroundCall(c)
            }
          }}
          path={mdiPhone}
          size={20}
          style={css.Notify_Btn}
        />
      </RnTouchableOpacity>
    </Wrapper>
  )
})

export const IncomingItemWithTimer = () => (
  <DidMountTimer>
    <IncomingItem />
  </DidMountTimer>
)
