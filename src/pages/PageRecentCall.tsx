import { observer } from 'mobx-react'
import moment from 'moment'
import type { FC } from 'react'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  mdiCallMade,
  mdiCallMissed,
  mdiCallReceived,
  mdiChevronRight,
  mdiLock,
  mdiPhone,
  mdiSpark,
  mdiStop,
  mdiVideo,
} from '#/assets/icons'
import { BalancedText } from '#/components/BalancedText'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { RnSwitch } from '#/components/RnSwitch'
import type { RecentCall } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { transcriptTurns } from '#/utils/aiSummary'
import { boxHeight, isLarge, isStacked } from '#/utils/largeFont'

// design call-detail (AI board ai-off / ai-processing / ai-done): one call from Recents,
//   call back, its summary made on this phone, and the other calls with this person
// a fixed box: RnIcon has flex: 1, and with flexBasis 'auto' iOS layout makes that a 0 px box
//   (the icon then sat under its word on the iPhone); a number basis works on iOS and web
const box = (n: number) => ({
  flexGrow: 0,
  flexShrink: 0,
  flexBasis: n,
  width: n,
  height: n,
})
const getCss = themed(t =>
  StyleSheet.create({
    Who: {
      alignItems: 'center',
      paddingTop: 0,
      paddingHorizontal: 24,
      paddingBottom: 16,
    },
    Name: {
      color: t.text,
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '700',
      textAlign: 'center',
    },
    Sub: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },
    // large font: the words wrap beside the arrow, which was alone on its own line
    SubCall: isLarge() ? { flexWrap: 'nowrap' } : {},
    SubText: {
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      ...(isStacked() ? { textAlign: 'center' } : null),
    },
    SubIcon: { ...box(16), marginRight: 4 },
    Chip: {
      marginRight: 4,
      paddingHorizontal: 4,
      borderRadius: 4,
      backgroundColor: t.surface,
      color: t.text2,
      fontSize: 12,
      lineHeight: 17,
      overflow: 'hidden',
    },
    // large font: Call over Video, each as wide as the page
    Acts: {
      flexDirection: isStacked() ? 'column' : 'row',
      paddingHorizontal: 16,
      paddingBottom: 16,
    },
    Primary: {
      flex: isStacked() ? 0 : 1,
      ...boxHeight(48),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    Secondary: {
      ...boxHeight(48),
      ...(isStacked() ? { marginTop: 12 } : { marginLeft: 12 }),
      // the board draws the edge inside its 24
      paddingHorizontal: 23,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    SecondaryText: { color: t.action, fontSize: 16, fontWeight: '600' },
    BtnIcon: { ...box(20), marginRight: 8 },
    Card: {
      marginHorizontal: 16,
      marginBottom: 12,
      padding: 16,
      borderRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      ...(t.cardRing ? { borderWidth: 1, borderColor: t.line } : {}),
    },
    Hd: { flexDirection: 'row', alignItems: 'center' },
    HdIcon: { ...box(20), marginRight: 8 },
    HdText: {
      flex: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 24,
      fontWeight: '700',
    },
    Priv: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    PrivIcon: { ...box(14), marginHorizontal: 3, marginRight: 11 },
    PrivText: { flex: 1, color: t.text3, fontSize: 12, lineHeight: 17 },
    Quote: { flexDirection: 'row', paddingVertical: 8 },
    QuoteRule: {
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    Ts: {
      marginRight: 12,
      color: t.action,
      fontSize: 14,
      lineHeight: 21,
      fontWeight: '600',
    },
    QuoteText: { flex: 1, color: t.text, fontSize: 14, lineHeight: 21 },
    More: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    Open: { transform: [{ rotate: '90deg' }] },
    // design ai-transcript (.card .full): one paragraph per turn, 8 px apart
    Full: { marginTop: 8, gap: 8 },
    Transcript: {
      color: t.text2,
      fontSize: 14,
      lineHeight: 21,
    },
    Speaker: { color: t.text, fontWeight: '600' },
    MoreText: {
      flex: 1,
      color: t.action,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Progress: {
      ...boxHeight(48),
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      // the board draws the edge inside its 16
      paddingHorizontal: 15,
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
      overflow: 'hidden',
    },
    Fill: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      backgroundColor: t.accentWeak,
    },
    ProgressText: {
      flex: 1,
      color: t.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Stop: { flexDirection: 'row', alignItems: 'center' },
    StopText: {
      marginLeft: 4,
      color: t.action,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Help: { marginTop: 8, color: t.text3, fontSize: 12, lineHeight: 18 },
    SwitchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 28,
      marginTop: 12,
    },
    SwitchText: {
      flex: 1,
      marginRight: 12,
      color: t.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    // design .sect: title font, Wa Modern rules it like a day header
    Sect: {
      marginHorizontal: t.dayRule ? 16 : 0,
      paddingTop: 16,
      paddingHorizontal: t.dayRule ? 0 : 16,
      borderBottomWidth: t.dayRule ? 1 : 0,
      borderColor: t.text,
      paddingBottom: 4,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 16,
      paddingVertical: 12,
    },
    RowRule: {
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    RowIcon: { ...box(16), marginRight: 8 },
    // large font: the length goes under the time; beside it, it shrank to tiny text
    RowBody: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: isLarge() ? 'wrap' : 'nowrap',
      alignItems: 'center',
    },
    RowWhen: { color: t.text2, fontSize: 14, lineHeight: 20 },
    RowVideo: { ...box(16), marginLeft: 8 },
    RowChip: { marginLeft: 8 },
    RowLen: {
      marginLeft: 'auto',
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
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
const when = (c: RecentCall) => {
  const m = createdAt(c)
  return `${dayLabel(m)} ${m.format('H:mm')}`
}
// "6 min 10 s" (design durOf); no line break inside, a lone "s" went to the next line at a large font
const dur = (ms?: number) => {
  const s = Math.round((ms || 0) / 1000)
  return intl`${Math.floor(s / 60)} min ${s % 60} s`.replace(/ /g, '\u00a0')
}
type Recent = RecentCall & { duration?: number }
const missedOf = (c: Recent) => c.incoming && !c.answered && !c.reason
const dirIcon = (c: Recent) =>
  missedOf(c) ? mdiCallMissed : c.incoming ? mdiCallReceived : mdiCallMade
const lenOf = (c: Recent) =>
  c.answered ? dur(c.duration) : c.incoming ? intl`Missed` : intl`No answer`

export const PageRecentCall: FC<{ id: string }> = observer(p => {
  const css = getCss()
  const t = ctx.theme.t
  const [full, setFull] = useState(false)
  // all saved calls, not only the page Recents has loaded so far
  const all = (ctx.auth.getCurrentData()?.recentCalls || []) as Recent[]
  const c = all.find(x => x.id === p.id)
  if (!c) {
    return null
  }
  const line =
    ctx.auth.resourceLines.length && c.lineValue
      ? c.lineLabel || c.lineValue
      : ''
  const others = all
    .filter(x => x.partyNumber === c.partyNumber && x.id !== c.id)
    .slice(0, 4)
  const s = ctx.ai.summaries[c.id]
  const callBack = () =>
    ctx.call.startCall(
      c.partyNumber,
      c.lineValue ? { extraHeaders: [`X-PBX-RPI: ${c.lineValue}`] } : undefined,
    )

  const head = (priv: string) => (
    <>
      <View style={css.Hd}>
        <RnIcon path={mdiSpark} size={20} color={t.action} style={css.HdIcon} />
        <RnText subTitle style={css.HdText}>
          {intl`Call summary`}
        </RnText>
      </View>
      {!!priv && (
        <View style={css.Priv}>
          <RnIcon
            path={mdiLock}
            size={14}
            color={t.text3}
            style={css.PrivIcon}
          />
          <RnText style={css.PrivText}>{priv}</RnText>
        </View>
      )}
    </>
  )
  const ja = ctx.intl.locale === 'ja'
  const summary = !ctx.ai.canCaption ? null : s?.quotes ? (
    <View style={css.Card}>
      {head(intl`Made on this phone, nothing sent. Exact words from the call.`)}
      <View>
        {s.quotes.map(([ts, q], i) => (
          <View key={i} style={[css.Quote, i > 0 && css.QuoteRule]}>
            <RnText style={css.Ts}>{ts}</RnText>
            <RnText style={css.QuoteText}>{ja ? `「${q}」` : `“${q}”`}</RnText>
          </View>
        ))}
      </View>
      {!!s.transcript && (
        <RnTouchableOpacity onPress={() => setFull(!full)} style={css.More}>
          <RnText style={css.MoreText}>{intl`Full transcript`}</RnText>
          <RnIcon
            path={mdiChevronRight}
            size={20}
            color={t.action}
            style={[box(20), full && css.Open]}
          />
        </RnTouchableOpacity>
      )}
      {full && !!s.transcript && (
        <View style={css.Full}>
          {transcriptTurns(s.transcript).map((l, i) => (
            <RnText key={i} selectable style={css.Transcript}>
              {l.me !== undefined && (
                <RnText style={css.Speaker}>
                  {l.me ? intl`You` : c?.partyName || c?.partyNumber || ''}
                  {'  '}
                </RnText>
              )}
              {l.text}
            </RnText>
          ))}
        </View>
      )}
    </View>
  ) : s ? (
    <View style={css.Card}>
      {head(intl`Made on this phone, nothing sent. Exact words from the call.`)}
      <View style={css.Progress}>
        <View style={[css.Fill, { width: `${s.pct || 0}%` }]} />
        <RnText style={css.ProgressText}>
          {intl`Summarizing… ${s.pct || 0}%`}
        </RnText>
        <RnTouchableOpacity
          onPress={() => ctx.ai.stopSummary(c.id)}
          style={css.Stop}
        >
          <RnIcon path={mdiStop} size={16} color={t.action} style={box(16)} />
          <RnText style={css.StopText}>{intl`Stop`}</RnText>
        </RnTouchableOpacity>
      </View>
      <RnText style={css.Help}>
        {intl`You can leave this page. It goes on.`}
      </RnText>
    </View>
  ) : !ctx.ai.summarize ? (
    <View style={css.Card}>
      {head('')}
      <View style={css.SwitchRow}>
        <RnText style={css.SwitchText}>
          {intl`Summarize calls on this phone`}
        </RnText>
        <RnTouchableOpacity onPress={() => ctx.ai.setSummarize(true)}>
          <RnSwitch enabled={false} />
        </RnTouchableOpacity>
      </View>
      <RnText style={css.Help}>
        {intl`Uses a model on this phone. Nothing is sent. Tell the other person before you turn it on.`}
      </RnText>
    </View>
  ) : null

  return (
    <Layout
      backLabel={intl`Recents`}
      menu='recents'
      noTopRule
      segment={[]}
      noTitle
      onBack={ctx.nav.backToPageCallRecents}
      title={c.partyName || c.partyNumber}
    >
      <View style={css.Who}>
        <BalancedText style={css.Name} lineHeight={css.Name.lineHeight}>
          {c.partyName || c.partyNumber}
        </BalancedText>
        {/* no number line when the number already is the name */}
        {(!!line || (!!c.partyName && c.partyName !== c.partyNumber)) && (
          <View style={css.Sub}>
            {!!line && <RnText style={css.Chip}>{line}</RnText>}
            {!!c.partyName && c.partyName !== c.partyNumber && (
              <RnText style={css.SubText}>{c.partyNumber}</RnText>
            )}
          </View>
        )}
        <View style={[css.Sub, css.SubCall]}>
          <RnIcon
            path={dirIcon(c)}
            size={16}
            color={missedOf(c) ? t.missed : t.text3}
            style={css.SubIcon}
          />
          <RnText style={css.SubText}>
            {`${c.incoming ? intl`Incoming` : intl`Outgoing`} · ${when(c)} · ${lenOf(c)}`}
          </RnText>
        </View>
      </View>
      <View style={css.Acts}>
        <RnTouchableOpacity onPress={callBack} style={css.Primary}>
          <RnIcon
            path={mdiPhone}
            size={20}
            color={t.onAccent}
            style={css.BtnIcon}
          />
          <RnText style={css.PrimaryText}>{intl`Call`}</RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity
          onPress={() => ctx.call.startVideoCall(c.partyNumber)}
          style={css.Secondary}
        >
          <RnIcon
            path={mdiVideo}
            size={20}
            color={t.action}
            style={css.BtnIcon}
          />
          <RnText style={css.SecondaryText}>{intl`Video`}</RnText>
        </RnTouchableOpacity>
      </View>
      {summary}
      {!!others.length && (
        <RnText subTitle style={css.Sect}>
          {intl`Calls with this person`}
        </RnText>
      )}
      {others.map((o, i) => {
        const l =
          ctx.auth.resourceLines.length && o.lineValue
            ? o.lineLabel || o.lineValue
            : ''
        return (
          <View key={o.id} style={[css.Row, i > 0 && css.RowRule]}>
            <RnIcon
              path={dirIcon(o)}
              size={16}
              color={missedOf(o) ? t.missed : t.text3}
              style={css.RowIcon}
            />
            <View style={css.RowBody}>
              <RnText style={css.RowWhen}>{when(o)}</RnText>
              {o.video && (
                <RnIcon
                  path={mdiVideo}
                  size={16}
                  color={t.text3}
                  style={css.RowVideo}
                />
              )}
              {!!l && <RnText style={[css.Chip, css.RowChip]}>{l}</RnText>}
              <RnText style={css.RowLen}>{lenOf(o)}</RnText>
            </View>
          </View>
        )
      })}
    </Layout>
  )
})
