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
  Overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
  },
  Notify: {
    flexDirection: 'row',
    alignItems: 'center',
    // design .notify: right under the status bar (top 3rem = the bar), 0.5rem from the sides,
    // 0.75rem padding (1rem on the left), a soft deep shadow
    marginHorizontal: 8,
    marginBottom: 8,
    padding: 12,
    paddingLeft: 16,
    shadowColor: 'black',
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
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
    padding: 10,
  },
  Notify_BtnBox: {
    marginHorizontal: 0,
    marginLeft: 12,
  },
  Notify_Name: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
  // design: the line the call came in on, as a small chip before "Incoming call"
  Notify_SubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  Notify_Chip: {
    paddingHorizontal: 4,
    borderRadius: 4,
    fontSize: 12,
    lineHeight: 17,
  },
  Notify_Sub: {
    fontSize: 14,
    lineHeight: 20,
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
  const lineValue = c.line?.split('/')[0].trim()
  const line =
    c.incoming && lineValue
      ? ctx.auth.resourceLines?.find(l => l.value === lineValue)?.key ||
        lineValue
      : ''
  const n = ctx.call.calls.filter(
    _ => _.incoming && !_.answered && _.id !== c.id,
  ).length

  return (
    <Wrapper>
      {ctx.call.shouldRingInNotify() && <IncomingItem />}
      <View style={css.Overlay} pointerEvents='box-none'>
        <RnTouchableOpacity
          style={[
            css.Notify,
            { backgroundColor: t.cardBg, borderRadius: t.radiusLg },
          ]}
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
            <RnText
              numberOfLines={2}
              style={[css.Notify_Name, { color: t.text }]}
            >
              {c.getDisplayName()}
            </RnText>
            <View style={css.Notify_SubRow}>
              {!!line && (
                <RnText
                  style={[
                    css.Notify_Chip,
                    { color: t.text2, backgroundColor: t.surface },
                  ]}
                >
                  {line}
                </RnText>
              )}
              <RnText style={[css.Notify_Sub, { color: t.text3 }]}>
                {intl`Incoming call`}
                {n > 0 ? ' (' + intl`${n} in background` + ')' : ''}
              </RnText>
            </View>
          </View>
          {!hideHangup && (
            <ButtonIcon
              bgcolor={t.missed}
              color='white'
              noborder
              onPress={c.hangupWithUnhold}
              path={mdiPhoneHangup}
              size={24}
              style={css.Notify_Btn}
              styleContainer={css.Notify_BtnBox}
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
            size={24}
            style={css.Notify_Btn}
            styleContainer={css.Notify_BtnBox}
          />
        </RnTouchableOpacity>
      </View>
    </Wrapper>
  )
})

export const IncomingItemWithTimer = () => (
  <DidMountTimer>
    <IncomingItem />
  </DidMountTimer>
)
