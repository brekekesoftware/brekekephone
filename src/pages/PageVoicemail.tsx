import { observable, reaction } from 'mobx'
import { observer } from 'mobx-react'
import moment from 'moment'
import { Component, Fragment } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import {
  mdiAccount,
  mdiAlertCircleOutline,
  mdiPhone,
  mdiRecordCircle,
  mdiVoicemail,
} from '#/assets/icons'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { isNumberName, monogram } from '#/utils/monogram'
import type { VoicemailRow } from '#/utils/voicemailRows'
import { countNewVoicemails, toVoicemailRow } from '#/utils/voicemailRows'

const mdiTrashCanOutline =
  'M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M7,6H17V19H7V6M9,8V17H11V8H9M13,8V17H15V8H13Z'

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
    Card: { marginHorizontal: 8, borderRadius: t.radius },
    CardOpen: { backgroundColor: t.surface, paddingBottom: 8 },
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 56,
      paddingVertical: 8,
      paddingHorizontal: 8,
    },
    Av: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    AvOpen: { backgroundColor: t.bg },
    AvText: { color: t.text2, fontSize: 14, fontWeight: '600' },
    Txt: { flex: 1, minWidth: 0 },
    Name: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    NameText: {
      flexShrink: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
    },
    NewDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: t.action },
    Sub: {
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    Actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 8 },
    Action: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 40,
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.line,
      backgroundColor: t.bg,
    },
    ActionText: { color: t.action, fontSize: 14, fontWeight: '600' },
    DeleteText: { color: t.missed },
    Note: {
      paddingTop: 16,
      paddingHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 16,
    },
    Wait: { paddingTop: 48 },
  }),
)

const jaWeekdays = '日月火水木金土'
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

@observer
export class PageVoicemail extends Component {
  @observable accessor rows: VoicemailRow[] = []
  @observable accessor loading = true
  @observable accessor failed = false
  @observable accessor recordingsTab = false
  @observable accessor openId = ''
  stopCountReaction?: () => void

  componentDidMount() {
    this.load()
    this.stopCountReaction = reaction(
      () => ctx.call.newVoicemailCount,
      () => this.load(),
    )
  }
  componentWillUnmount() {
    this.stopCountReaction?.()
  }

  load = async () => {
    this.failed = false
    try {
      const res = await ctx.pbx.getVoicemails()
      // Recents shows this count too: keep both the same
      ctx.call.setNewVoicemailCount(countNewVoicemails(res))
      this.rows = (res || [])
        .map(v => toVoicemailRow(v, n => getPbxName({ partyNumber: n })))
        .sort((a, b) => b.time - a.time)
    } catch (err) {
      console.error('PageVoicemail getVoicemails error:', err)
      this.failed = true
    }
    this.loading = false
  }
  retry = () => {
    this.loading = true
    this.load()
  }

  delete = (r: VoicemailRow) =>
    RnAlert.prompt({
      title: intl`Delete this message?`,
      message: r.name,
      confirmText: intl`Delete`,
      danger: true,
      onConfirm: async () => {
        try {
          await ctx.pbx.deleteVoicemail(r.id)
          this.rows = this.rows.filter(x => x.id !== r.id)
        } catch (err) {
          RnAlert.error({
            message: intlDebug`Failed to delete the message`,
            err: err as Error,
          })
        }
      },
    })

  renderRow = (r: VoicemailRow) => {
    const css = getCss()
    const t = ctx.theme.t
    const open = this.openId === r.id
    return (
      <View style={[css.Card, open && css.CardOpen]}>
        <RnTouchableOpacity
          style={css.Row}
          onPress={() => (this.openId = open ? '' : r.id)}
          accessibilityLabel={r.name}
        >
          <View style={[css.Av, open && css.AvOpen]}>
            {isNumberName(r.name) ? (
              <RnIcon path={mdiAccount} color={t.text2} size={22} />
            ) : (
              <RnText style={css.AvText}>{monogram(r.name)}</RnText>
            )}
          </View>
          <View style={css.Txt}>
            <View style={css.Name}>
              <RnText singleLine style={css.NameText}>
                {r.name}
              </RnText>
              {r.isNew && <View style={css.NewDot} />}
            </View>
            <RnText singleLine style={css.Sub}>
              {moment(r.time).format('H:mm')} · {r.length}
            </RnText>
          </View>
        </RnTouchableOpacity>
        {open && (
          <View style={css.Actions}>
            <RnTouchableOpacity
              style={css.Action}
              accessibilityLabel={intl`Call back`}
              onPress={() => ctx.call.startCall(r.number)}
            >
              <RnIcon path={mdiPhone} color={t.action} size={18} />
              <RnText style={css.ActionText}>{intl`Call back`}</RnText>
            </RnTouchableOpacity>
            {!r.isRecording && (
              <RnTouchableOpacity
                style={css.Action}
                accessibilityLabel={intl`Delete`}
                onPress={() => this.delete(r)}
              >
                <RnIcon path={mdiTrashCanOutline} color={t.missed} size={18} />
                <RnText style={[css.ActionText, css.DeleteText]}>
                  {intl`Delete`}
                </RnText>
              </RnTouchableOpacity>
            )}
          </View>
        )}
      </View>
    )
  }

  renderList = () => {
    const css = getCss()
    if (this.loading) {
      return (
        <ActivityIndicator
          style={css.Wait}
          size='small'
          color={ctx.theme.t.text3}
        />
      )
    }
    if (this.failed) {
      return (
        <EmptyState
          icon={mdiAlertCircleOutline}
          title={intl`Could not load messages`}
          help={intl`Check the connection, then try again.`}
          action={{ label: intl`Try again`, onPress: this.retry }}
        />
      )
    }
    const rows = this.rows.filter(r => r.isRecording === this.recordingsTab)
    if (!rows.length) {
      return this.recordingsTab ? (
        <EmptyState
          icon={mdiRecordCircle}
          title={intl`No recordings`}
          help={intl`Calls you record show here.`}
        />
      ) : (
        <EmptyState
          icon={mdiVoicemail}
          title={intl`No messages`}
          help={intl`Voicemails left for you show here.`}
        />
      )
    }
    let lastDay = ''
    return (
      <>
        {rows.map(r => {
          const day = dayLabel(moment(r.time))
          const dayHeader = day !== lastDay && (
            <RnText subTitle style={css.Day}>
              {day}
            </RnText>
          )
          lastDay = day
          return (
            <Fragment key={r.id}>
              {dayHeader}
              {this.renderRow(r)}
            </Fragment>
          )
        })}
        {this.recordingsTab && (
          <RnText style={css.Note}>{intl`Only your own calls.`}</RnText>
        )}
        <RnText style={css.Note}>{intl`Playing needs a newer PBX`}</RnText>
      </>
    )
  }

  render() {
    const newMessages = this.rows.filter(r => !r.isRecording && r.isNew).length
    return (
      <Layout
        menu='recents'
        onBack={ctx.nav.backToPageCallRecents}
        backLabel={intl`Recents`}
        title={intl`Voicemail`}
        navIcons={[
          {
            path: mdiVoicemail,
            label: intl`Call voicemail`,
            onPress: () => ctx.call.startCall('8'),
          },
        ]}
        segment={[
          {
            key: 'messages',
            label: intl`Messages`,
            count: newMessages || undefined,
            active: !this.recordingsTab,
            onPress: () => (this.recordingsTab = false),
          },
          {
            key: 'recordings',
            label: intl`My recordings`,
            active: this.recordingsTab,
            onPress: () => (this.recordingsTab = true),
          },
        ]}
      >
        {this.renderList()}
      </Layout>
    )
  }
}
