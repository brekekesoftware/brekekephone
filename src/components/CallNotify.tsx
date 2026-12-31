import { action, observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component, Fragment } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiPhone, mdiPhoneHangup } from '#/assets/icons'
import { ButtonIcon } from '#/components/ButtonIcon'
import { IncomingItem } from '#/components/CallVoicesUI'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { SmartImage } from '#/components/SmartImage'
import { isWeb } from '#/config'
import type { Call } from '#/stores/Call'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnStacker } from '#/stores/RnStacker'
import { timerStore } from '#/stores/timerStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { callPhoto } from '#/utils/callPhoto'
import { isStacked, tall } from '#/utils/largeFont'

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
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  Notify_Many: {
    marginHorizontal: 8,
    marginBottom: 8,
    shadowColor: 'black',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  Notify_ManyFirst: {
    marginHorizontal: 0,
    marginBottom: 0,
    shadowOpacity: 0,
    elevation: 0,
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
  // large font: the buttons go on their own line under the name
  Stacked: { flexWrap: 'wrap', justifyContent: 'flex-end' },
  // the buttons stay together: they wrap as one
  Btns: { flexDirection: 'row', alignItems: 'center' },
  Stacked_Info: { minWidth: '75%' },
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
  // design many-incoming: the other ringing callers, one row each under the first caller
  Waiting_Box: {
    marginHorizontal: 8,
    marginTop: -4,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingBottom: 4,
  },
  // design many-incoming .wlab: '2 more waiting' over the waiting rows, a thin line above it
  Waiting_Label: {
    paddingTop: 8,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  // design many-incoming .tm: ring time 600 weight, tabular digits
  Waiting_Time: {
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  Waiting_Row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  Waiting_Avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Waiting_Btn: {
    padding: 7,
  },
  // design .answer.sm.pill: 44 px high, 0.75rem left / 1rem right, 20 px icon, 0.5rem gap
  Pickup_Btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingLeft: 12,
    paddingRight: 16,
    marginLeft: 12,
  },
  Pickup_Label: {
    color: 'white',
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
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
  // do not show notify if in page call manage, unless on web the page shows another call
  // (the debounced updateCurrentCall switches the page back to the talking call, BUG-1225)
  if (
    ctx.call.inPageCallManage &&
    !(c && isWeb && ctx.call.displayingCallId !== c.id)
  ) {
    return null
  }
  if (!c) {
    return <PickupNotify />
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
  const photo = callPhoto(c)
  // design many-incoming: 3+ ringing calls list each waiting caller with its own buttons
  const waiting = ctx.call.calls.filter(
    _ => _.incoming && !_.answered && _.id !== c.id,
  )
  const many = waiting.length >= 2
  // board custom-ring: over the company page the ring opened, the card sits 4 lower
  const top = RnStacker.stacks[RnStacker.stacks.length - 1]
  const overRingPage =
    top?.name === 'PageCustomPage' &&
    ctx.auth.getCustomPageById(ctx.auth.activeCustomPageId || '')?.incoming === 'open'
  const answerCall = (x: Call) => {
    x.answer()
    if (ctx.call.calls.some(_ => _.answered && _.id !== x.id)) {
      ctx.call.onSelectBackgroundCall(x)
    }
  }

  return (
    <Wrapper>
      {ctx.call.shouldRingInNotify() && <IncomingItem />}
      <View
        style={[css.Overlay, overRingPage && { marginTop: 4 }]}
        pointerEvents='box-none'
      >
        <View
          style={
            many
              ? [
                  css.Notify_Many,
                  { backgroundColor: t.cardBg, borderRadius: t.radiusLg },
                ]
              : undefined
          }
        >
          <RnTouchableOpacity
            style={[
              css.Notify,
              isStacked() && css.Stacked,
              many
                ? css.Notify_ManyFirst
                : { backgroundColor: t.cardBg, borderRadius: t.radiusLg },
            ]}
            onPress={() => ctx.nav.goToPageCallManage()}
          >
            {/* board incoming-banner: the caller's face; a web-page picture falls back to the UC photo */}
            {!!photo && (
              <View style={css.Notify_Avatar}>
                <SmartImage
                  uri={photo}
                  name={c.getDisplayName()}
                  style={{ flex: 1, aspectRatio: 1 }}
                  incoming={c.incoming}
                />
              </View>
            )}
            <View style={[css.Notify_Info, isStacked() && css.Stacked_Info]}>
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
                  {many
                    ? c.partyNumber || intl`Incoming call`
                    : intl`Incoming call`}
                  {/* A55: with 3+ calls the count is the label over the list (board many-incoming .wlab) */}
                  {n > 0 && !many && ' · '}
                  {n > 0 && !many && (
                    <RnText style={{ color: t.text2, fontWeight: '600' }}>
                      {intl`${n} more waiting`}
                    </RnText>
                  )}
                </RnText>
              </View>
            </View>
            <View style={css.Btns}>
              {!hideHangup && (
                <ButtonIcon
                  bgcolor={t.missed}
                  color='white'
                  label={intl`Decline`}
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
                label={intl`Answer`}
                noborder
                onPress={() => answerCall(c)}
                path={mdiPhone}
                size={24}
                style={css.Notify_Btn}
                styleContainer={css.Notify_BtnBox}
              />
            </View>
          </RnTouchableOpacity>
          {many && (
            <View style={css.Waiting_Box}>
              <RnText
                style={[
                  css.Waiting_Label,
                  { color: t.text3, borderTopColor: t.line },
                ]}
              >
                {intl`${n} more waiting`}
              </RnText>
              {waiting.slice(0, 3).map(w => (
                <WaitingRow
                  key={w.id}
                  call={w}
                  hideHangup={configure?.['webphone.call.hangup'] === 'false'}
                  onAnswer={() => answerCall(w)}
                />
              ))}
            </View>
          )}
        </View>
      </View>
    </Wrapper>
  )
})

// one waiting caller: photo or phone icon, name, 'number · m:ss', Decline, Answer.
// Both buttons close over this row's own Call, never an index.
const WaitingRow = observer(
  ({
    call: w,
    hideHangup,
    onAnswer,
  }: {
    call: Call
    hideHangup: boolean
    onAnswer: () => void
  }) => {
    const t = ctx.theme.t
    const photo = callPhoto(w)
    const secs = Math.max(0, Math.floor((timerStore.now - w.createdAt) / 1000))
    const ring = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
    return (
      <View
        style={[css.Waiting_Row, isStacked() && css.Stacked]}
        testID={`waiting-${w.id}`}
      >
        <View style={[css.Waiting_Avatar, { backgroundColor: t.surface }]}>
          {photo ? (
            <SmartImage
              uri={photo}
              name={w.getDisplayName()}
              style={{ flex: 1, aspectRatio: 1 }}
              incoming={w.incoming}
            />
          ) : (
            <RnIcon path={mdiPhone} size={18} color={t.text3} />
          )}
        </View>
        <View style={[css.Notify_Info, isStacked() && css.Stacked_Info]}>
          <RnText
            numberOfLines={1}
            style={[css.Notify_Name, { color: t.text }]}
          >
            {w.getDisplayName()}
          </RnText>
          <RnText
            numberOfLines={1}
            style={[css.Notify_Sub, { color: t.text3 }]}
          >
            {`${w.partyNumber || intl`Incoming call`} · `}
            {/* A55: board many-incoming .tm: the ring time in the warn colour, bold */}
            <RnText style={[css.Waiting_Time, { color: t.warn }]}>
              {ring}
            </RnText>
          </RnText>
        </View>
        <View style={css.Btns}>
          {!hideHangup && (
            <ButtonIcon
              bgcolor={t.missed}
              color='white'
              label={intl`Decline`}
              noborder
              onPress={w.hangupWithUnhold}
              path={mdiPhoneHangup}
              size={20}
              style={css.Waiting_Btn}
              styleContainer={css.Notify_BtnBox}
            />
          )}
          <ButtonIcon
            bgcolor={answerGreen}
            color='white'
            label={intl`Answer`}
            noborder
            onPress={onAnswer}
            path={mdiPhone}
            size={20}
            style={css.Waiting_Btn}
            styleContainer={css.Notify_BtnBox}
          />
        </View>
      </View>
    )
  },
)

export const IncomingItemWithTimer = () => (
  <DidMountTimer>
    <IncomingItem />
  </DidMountTimer>
)

// design incoming-pickup: a colleague in this user's call pickup group rings: the caller,
// "Ringing at <colleague>" and one Pick up button (dials *<colleague ext>, the PBX's
// directed call pickup). Only while this user has no call of their own.
export const PickupNotify = observer(() => {
  const p = ctx.contact.pickupRinging
  if (!p || ctx.call.calls.length) {
    return null
  }
  const t = ctx.theme.t
  const caller = p.talker.other
    ? getPbxName({ partyNumber: p.talker.other }) || p.talker.other
    : intl`Incoming call`
  return (
    <View style={css.Overlay} pointerEvents='box-none'>
      <View
        style={[
          css.Notify,
          isStacked() && css.Stacked,
          { backgroundColor: t.cardBg, borderRadius: t.radiusLg },
        ]}
      >
        <View style={[css.Notify_Info, isStacked() && css.Stacked_Info]}>
          <RnText
            numberOfLines={2}
            style={[css.Notify_Name, { color: t.text }]}
          >
            {caller}
          </RnText>
          <RnText style={[css.Notify_Sub, { color: t.text3 }]}>
            {intl`Ringing at ${p.user.name || p.user.id}`}
          </RnText>
        </View>
        <RnTouchableOpacity
          accessibilityLabel={intl`Pick up`}
          style={[css.Pickup_Btn, tall(44), { backgroundColor: answerGreen }]}
          onPress={() => ctx.call.startPickupCall(p.user.id, p.talker.other)}
        >
          <RnIcon
            path={mdiPhone}
            size={20}
            color='white'
            style={{ flexGrow: 0 }}
          />
          <RnText style={css.Pickup_Label}>{intl`Pick up`}</RnText>
        </RnTouchableOpacity>
      </View>
    </View>
  )
})
