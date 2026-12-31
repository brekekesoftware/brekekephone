import { observer } from 'mobx-react'
import moment from 'moment'
import { Component, Fragment } from 'react'
import type { NativeEventSubscription } from 'react-native'
import { AppState, StyleSheet, View } from 'react-native'

import {
  mdiCallMissed,
  mdiClockOutline,
  mdiMagnify,
  mdiPhone,
  mdiVideo,
  mdiVoicemail,
} from '#/assets/icons'
import { UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import { isAndroid, isIos } from '#/config'
import type { RecentCall } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { isPbxDown } from '#/utils/colleaguesView'
import { PushNotification } from '#/utils/PushNotification'
import {
  isMissedCall,
  isSameRecentRow,
  recentCreatedAt,
} from '#/utils/recentRows'

const getCss = themed(t =>
  StyleSheet.create({
    Day: {
      marginHorizontal: t.dayRule ? 16 : 0,
      paddingTop: 16,
      paddingBottom: 4,
      paddingHorizontal: t.dayRule ? 0 : 16,
      borderBottomWidth: t.dayRule ? 1 : 0,
      borderColor: t.text,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    DayFirst: { paddingTop: 8 },
    More: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      // board recents-more: a 48 pt button, 8 pt over and 16 pt under it
      minHeight: 72,
      paddingTop: 8,
      paddingBottom: 16,
    },
    MoreText: { color: t.action, fontSize: 16, fontWeight: '600' },
    Wait: { color: t.text2, fontSize: 16, fontWeight: '600' },
  }),
)

const jaWeekdays = '日月火水木金土'
const createdAt = recentCreatedAt
const dayLabel = (m: moment.Moment) => {
  const n = moment().startOf('day').diff(m.clone().startOf('day'), 'days')
  if (n === 0) {
    return intl`Today`
  }
  if (n === 1) {
    return intl`Yesterday`
  }
  return ctx.intl.locale === 'ja'
    ? `${m.month() + 1}月${m.date()}日（${jaWeekdays[m.day()]}）`
    : m.clone().locale('en').format('ddd, MMM D')
}
// answered by a colleague (reason set) is not missed: not red, not in the Missed count
const isMissed = isMissedCall

@observer
export class PageCallRecents extends Component {
  appStateSubscription?: NativeEventSubscription
  componentDidMount() {
    if (isIos || isAndroid) {
      const h = () => {
        if (AppState.currentState === 'active') {
          PushNotification.resetBadgeNumber()
        }
      }
      // reset notification badge whenever go to this page
      h()
      this.appStateSubscription = AppState.addEventListener('change', h)
    }
    ctx.auth.rcFirstTimeLoadData()
  }
  componentWillUnmount = () => {
    this.appStateSubscription?.remove()
    ctx.auth.cRecentCalls = []
    ctx.auth.rcPage = 0
  }

  getAvatar = (id: string) => {
    const ucUser = ctx.contact.getUcUserById(id) || {}
    return {
      id,
      avatar: ucUser.avatar,
    }
  }

  setMissedOnly = (v: boolean) => {
    ctx.auth.rcMissedOnly = v
    ctx.auth.rcSearchRecentCall()
  }

  getRuns = () => {
    const runs: { c: RecentCall; n: number; day: string; time: string }[] = []
    ctx.auth.cRecentCalls.forEach(c => {
      const m = createdAt(c)
      const day = dayLabel(m)
      const r = runs[runs.length - 1]
      if (r && isSameRecentRow(c, r.c)) {
        r.n++
        return
      }
      runs.push({ c, n: 1, day, time: m.format('H:mm') })
    })
    return runs
  }

  renderEmpty = (icon: string, title: string, help: string) => (
    <EmptyState icon={icon} title={title} help={help} />
  )

  render() {
    const tcss = getCss()
    const q = ctx.contact.callSearchRecents
    const all = ctx.auth.getCurrentData()?.recentCalls || []
    const isEmpty = !all.length && !ctx.auth.rcLoading
    const missedCount = all.filter(isMissed).length
    // design: while a call rings, the ringing card covers the page top: only the title and the list show under it
    const underRing =
      !q &&
      !ctx.call.inPageCallManage &&
      (!!ctx.call.getCallInNotify() ||
        (!!ctx.contact.pickupRinging && !ctx.call.calls.length))
    const onSearch = (v: string) => {
      ctx.contact.callSearchRecents = v
      if (v) {
        ctx.auth.rcMissedOnly = false
      }
      ctx.auth.rcSearchRecentCall()
    }
    const runs = this.getRuns()
    let lastDay = ''
    return (
      <Layout
        menu='recents'
        subMenu='recents'
        title={intl`Recents`}
        topPad={underRing ? 16 : undefined}
        search={
          isEmpty || underRing
            ? undefined
            : {
                value: q,
                onValueChange: onSearch,
                placeholder: intl`Search name or number`,
              }
        }
        segment={
          q || isEmpty || underRing
            ? undefined
            : [
                {
                  key: 'all',
                  label: intl`All`,
                  active: !ctx.auth.rcMissedOnly,
                  onPress: () => this.setMissedOnly(false),
                },
                {
                  key: 'missed',
                  label: intl`Missed`,
                  count: missedCount,
                  active: ctx.auth.rcMissedOnly,
                  onPress: () => this.setMissedOnly(true),
                },
              ]
        }
      >
        {isEmpty &&
          this.renderEmpty(
            mdiClockOutline,
            intl`No calls yet`,
            intl`Your calls show here.`,
          )}
        {!!q &&
          !runs.length &&
          !ctx.auth.rcLoading &&
          this.renderEmpty(
            mdiMagnify,
            intl`No results`,
            intl`Try another name or number.`,
          )}
        {!isEmpty && !q && !underRing && (
          <UserItem
            isRecentCall
            name={intl`Voicemail`}
            subIcon={mdiVoicemail}
            subText={
              // the count is only known once the PBX gave it: before that, never claim zero new
              !ctx.call.voicemailCountKnown
                ? isPbxDown(ctx.auth.pbxState, ctx.auth.pbxTotalFailure)
                  ? intl`Could not load messages`
                  : intl`Loading…`
                : ctx.call.newVoicemailCount === 1
                  ? intl`1 new message`
                  : ctx.call.newVoicemailCount
                    ? intl`${ctx.call.newVoicemailCount} new messages`
                    : intl`No new messages`
            }
            icons={[mdiPhone]}
            iconFuncs={[() => ctx.call.startCall('8')]}
            loadings
            canTouch
            onPress={ctx.nav.goToPageVoicemail}
          />
        )}
        {!isEmpty &&
          !q &&
          ctx.auth.rcMissedOnly &&
          !runs.length &&
          !ctx.auth.rcLoading &&
          this.renderEmpty(
            mdiCallMissed,
            intl`No missed calls`,
            intl`Calls you did not answer show here.`,
          )}
        {runs.map(({ c, n, day, time }, i) => {
          const dayHeader = day !== lastDay && (
            <RnText
              subTitle
              style={[tcss.Day, !lastDay && !!q && tcss.DayFirst]}
            >
              {day}
            </RnText>
          )
          lastDay = day
          const line =
            ctx.auth.resourceLines.length && c.lineValue
              ? c.lineLabel || c.lineValue
              : ''
          const option =
            (ctx.auth.resourceLines.length &&
              c.lineValue && {
                extraHeaders: [`X-PBX-RPI: ${c.lineValue}`],
              }) ||
            undefined
          return (
            <Fragment key={i}>
              {dayHeader}
              <UserItem
                iconFuncs={[
                  // a video call is called back with video, like the design
                  c.video
                    ? () => ctx.call.startVideoCall(c.partyNumber)
                    : // update extraHeaders if start call with line value
                      () => ctx.call.startCall(c.partyNumber, option),
                ]}
                loadings
                {...ctx.contact.getUcUserById(c.partyNumber)}
                icons={c.partyNumber ? [c.video ? mdiVideo : mdiPhone] : []}
                // proposal 05: the screen reader says who the button calls
                iconLabels={[
                  c.video
                    ? intl`Video call ${c.partyName || c.partyNumber}`
                    : intl`Call ${c.partyName || c.partyNumber}`,
                ]}
                isRecentCall
                // design: a row opens the call's page (call back, summary, other calls)
                canTouch
                onPress={() => ctx.nav.goToPageRecentCall({ id: c.id })}
                {...this.getAvatar(c.partyNumber)}
                {...c}
                created={time}
                count={n}
                line={line}
                divider={!dayHeader}
                hit={q}
              />
            </Fragment>
          )
        })}
        {ctx.auth.rcLoading ? (
          <View style={tcss.More}>
            <ActivityIndicator size='small' color={tcss.MoreText.color} />
            <RnText style={tcss.Wait}>{intl`Loading…`}</RnText>
          </View>
        ) : ctx.auth.cRecentCalls.length < ctx.auth.rcCount ? (
          <RnTouchableOpacity onPress={ctx.auth.rcLoadMore} style={tcss.More}>
            <RnText
              style={tcss.MoreText}
            >{intl`Load more recent calls`}</RnText>
          </RnTouchableOpacity>
        ) : null}
      </Layout>
    )
  }
}
