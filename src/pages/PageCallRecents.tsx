import { observer } from 'mobx-react'
import moment from 'moment'
import { Component, Fragment } from 'react'
import type { NativeEventSubscription } from 'react-native'
import { AppState, StyleSheet, View } from 'react-native'

import {
  mdiClockOutline,
  mdiMagnify,
  mdiPhone,
  mdiVoicemail,
} from '#/assets/icons'
import { UserItem } from '#/components/ContactUserItem'
import { Layout } from '#/components/Layout'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { isIos } from '#/config'
import type { RecentCall } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { PushNotification } from '#/utils/PushNotification'

const css = StyleSheet.create({
  Loading: {
    marginTop: 20,
  },
})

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
    Empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 64,
    },
    EmptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    EmptyTitle: {
      color: t.text,
      fontSize: 20,
      lineHeight: 28,
      fontWeight: '600',
    },
    EmptyHelp: {
      marginTop: 4,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      textAlign: 'center',
    },
  }),
)

const jaWeekdays = '日月火水木金土'
const createdAt = (c: RecentCall) => {
  const m = moment(c.created, 'HH:mm - MMM D', 'en')
  if (m.isAfter(moment().endOf('day'))) {
    m.subtract(1, 'year')
  }
  return m
}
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
const isMissed = (c: RecentCall) => c.incoming && !c.answered

@observer
export class PageCallRecents extends Component {
  appStateSubscription?: NativeEventSubscription
  componentDidMount() {
    if (isIos) {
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
      if (
        r &&
        c.partyNumber &&
        r.c.partyNumber === c.partyNumber &&
        r.day === day &&
        isMissed(r.c) === isMissed(c)
      ) {
        r.n++
        return
      }
      runs.push({ c, n: 1, day, time: m.format('H:mm') })
    })
    return runs
  }

  renderEmpty = (icon: string, title: string, help: string) => {
    const tcss = getCss()
    return (
      <View style={tcss.Empty}>
        <View style={tcss.EmptyIcon}>
          <RnIcon path={icon} color={ctx.theme.t.text3} size={32} />
        </View>
        <RnText style={tcss.EmptyTitle}>{title}</RnText>
        <RnText style={tcss.EmptyHelp}>{help}</RnText>
      </View>
    )
  }

  render() {
    const tcss = getCss()
    const q = ctx.contact.callSearchRecents
    const all = ctx.auth.getCurrentData()?.recentCalls || []
    const isEmpty = !all.length && !ctx.auth.rcLoading
    const missedCount = all.filter(isMissed).length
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
        search={
          isEmpty
            ? undefined
            : {
                value: q,
                onValueChange: onSearch,
                placeholder: intl`Search name or number`,
              }
        }
        segment={
          q || isEmpty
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
        {!isEmpty && !q && (
          <UserItem
            isRecentCall
            name={intl`Voicemail`}
            subIcon={mdiVoicemail}
            subText={
              ctx.call.newVoicemailCount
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
                  // update extraHeaders if start call with line value
                  () => ctx.call.startCall(c.partyNumber, option),
                ]}
                loadings
                {...ctx.contact.getUcUserById(c.partyNumber)}
                icons={c.partyNumber ? [mdiPhone] : []}
                isRecentCall
                canTouch={ctx.auth.getCurrentAccount()?.ucEnabled}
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
          <RnText
            style={css.Loading}
            warning
            small
            normal
            center
          >{intl`Loading...`}</RnText>
        ) : ctx.auth.cRecentCalls.length < ctx.auth.rcCount ? (
          <RnTouchableOpacity onPress={ctx.auth.rcLoadMore}>
            <RnText
              style={css.Loading}
              primary
              small
              normal
              center
            >{intl`Load more recent calls`}</RnText>
          </RnTouchableOpacity>
        ) : null}
      </Layout>
    )
  }
}
