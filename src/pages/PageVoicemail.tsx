import { observable, reaction } from 'mobx'
import { observer } from 'mobx-react'
import moment from 'moment'
import { Component, Fragment } from 'react'
import type { GestureResponderEvent } from 'react-native'
import { StyleSheet, View } from 'react-native'
import Share from 'react-native-share'
import type { OnLoadData, OnProgressData, VideoRef } from 'react-native-video'
import Video from 'react-native-video'

import {
  mdiAccount,
  mdiAlertCircleOutline,
  mdiLock,
  mdiOpenInNew,
  mdiPause,
  mdiPhone,
  mdiPlay,
  mdiRecordCircle,
  mdiVoicemail,
} from '#/assets/icons'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { isStacked } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'
import { isNumberName, monogram } from '#/utils/monogram'
import {
  deleteVoicemailAudioFile,
  getVoicemailAudioFile,
  namedVoicemailCopy,
} from '#/utils/voicemailAudio'
import type { VoicemailRow } from '#/utils/voicemailRows'
import {
  countNewVoicemails,
  playClock,
  toVoicemailRow,
  voicemailName,
} from '#/utils/voicemailRows'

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
    CardOpen: {
      marginHorizontal: 16,
      marginBottom: 8,
      padding: 16,
      borderRadius: t.radiusLg,
      backgroundColor: t.cardBg,
    },
    // paddingVertical/Horizontal of Row win over padding: zero them by name
    RowOpen: {
      minHeight: 40,
      paddingVertical: 0,
      paddingHorizontal: 0,
      gap: 8,
    },
    DayFirst: { paddingTop: 8 },
    SubOpen: { fontSize: 12, lineHeight: 16 },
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
    NameOpen: { fontWeight: '700' },
    NewDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: t.action },
    // large font: Play goes under the words, at the right
    RowStacked: { flexWrap: 'wrap' },
    TxtStacked: { flexBasis: '70%' },
    PillStacked: { marginLeft: 'auto' },
    PlayPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 32,
      paddingLeft: 8,
      paddingRight: 12,
      borderRadius: 16,
      backgroundColor: t.surface,
    },
    PlayPillText: { color: t.action, fontSize: 14, fontWeight: '600' },
    Disabled: { opacity: 0.4 },
    PlayBtn: {
      width: 40,
      height: 40,
      borderRadius: t.radius,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    // 24 pt tap area, track 16 pt under the head and 6 pt over the times
    Seek: { height: 24, justifyContent: 'center' },
    SeekBox: { marginTop: 7, marginBottom: -3 },
    Track: { height: 6, borderRadius: 3, backgroundColor: t.lineStrong },
    Fill: { height: 6, borderRadius: 3, backgroundColor: t.action },
    Clock: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingBottom: 12,
    },
    ClockText: {
      color: t.text3,
      fontSize: 12,
      lineHeight: 16,
      fontVariant: ['tabular-nums'],
    },
    // design .vmline: icon + one line under the player; grey, red when play failed
    PlayLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingBottom: 12,
    },
    PlayLineText: {
      flex: 1,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
    },
    PlayError: { color: t.missed },
    Sub: {
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    Actions: { flexDirection: 'row', gap: 12 },
    Action: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 48,
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    ActionText: { color: t.action, fontSize: 16, fontWeight: '600' },
    DeleteText: { color: t.missed },
    Note: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingTop: 8,
      paddingHorizontal: 16,
    },
    NoteText: {
      flex: 1,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    Wait: { paddingTop: 48 },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20 },
    IconSmall: { flexGrow: 0, flexShrink: 0, flexBasis: 16, width: 16 },
    IconLock: { flexGrow: 0, flexShrink: 0, flexBasis: 14, width: 14 },
    IconAction: { flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20 },
    Player: {
      position: 'absolute',
      width: 0,
      height: 0,
      opacity: 0,
      overflow: 'hidden',
    },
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
  // player of the open row: the sound is fetched only on Play
  @observable accessor file = ''
  @observable accessor fetching = false
  @observable accessor playFailed = false
  @observable accessor paused = true
  @observable accessor position = 0
  @observable accessor duration = 0
  seekWidth = 0
  player: VideoRef | null = null
  stopCountReaction?: () => void
  stopCallReaction?: () => void

  componentDidMount() {
    this.load()
    this.stopCountReaction = reaction(
      () => ctx.call.newVoicemailCount,
      () => this.load(),
    )
    // a call must never share the sound with a message: stop playing when one starts
    this.stopCallReaction = reaction(
      () => ctx.call.calls.length,
      n => n && (this.paused = true),
    )
  }
  componentWillUnmount() {
    this.stopCountReaction?.()
    this.stopCallReaction?.()
  }

  get inCall() {
    return ctx.call.calls.length > 0
  }
  open = (r: VoicemailRow) => {
    if (this.openId === r.id) {
      this.openId = ''
      this.paused = true
      return
    }
    this.openId = r.id
    this.file = ''
    this.paused = true
    this.position = 0
    this.duration = 0
    this.playFailed = false
    this.play(r)
  }
  play = async (r: VoicemailRow) => {
    if (this.inCall || this.fetching) {
      return
    }
    if (this.file) {
      if (this.duration && this.position >= this.duration - 0.3) {
        this.player?.seek(0)
        this.position = 0
      }
      BrekekeUtils.resetAudioConfig()
      this.paused = false
      return
    }
    this.playFailed = false
    this.fetching = true
    try {
      const f = await getVoicemailAudioFile(r.id)
      if (this.openId !== r.id) {
        return
      }
      BrekekeUtils.resetAudioConfig()
      this.file = f
      this.paused = false
      if (r.isNew) {
        this.markRead(r)
      }
    } catch (err) {
      // no retry by itself: repeated login errors can block the account on the PBX
      console.error('PageVoicemail play error:', err)
      if (this.openId === r.id) {
        this.playFailed = true
      }
    } finally {
      this.fetching = false
    }
  }
  markRead = async (r: VoicemailRow) => {
    const accountId = ctx.auth.signedInId
    try {
      await ctx.pbx.markVoicemailRead(r.id)
      this.rows = this.rows.map(x =>
        x.id === r.id ? { ...x, isNew: false } : x,
      )
      if (!r.isRecording) {
        ctx.call.setNewVoicemailCountOf(
          accountId,
          Math.max(0, ctx.call.newVoicemailCount - 1),
        )
      }
    } catch (err) {
      console.error('PageVoicemail markVoicemailRead error:', err)
    }
  }
  seek = (e: GestureResponderEvent) => {
    if (!this.file || !this.duration || !this.seekWidth) {
      return
    }
    const x = Math.min(Math.max(e.nativeEvent.locationX, 0), this.seekWidth)
    const s = (x / this.seekWidth) * this.duration
    this.player?.seek(s)
    this.position = s
  }
  save = async (r: VoicemailRow) => {
    try {
      // iOS shows the file's own name in the share sheet and Files, not `filename`
      const name = `${r.number}-${moment(r.time).format('YYYYMMDD-HHmm')}`
      const file = await namedVoicemailCopy(this.file, name)
      await Share.open({
        url: `file://${file}`,
        type: 'audio/wav',
        filename: name,
        failOnCancel: false,
      })
    } catch (err) {
      console.error('PageVoicemail save error:', err)
    }
  }
  onLoad = (d: OnLoadData) => (this.duration = d.duration)
  onProgress = (d: OnProgressData) => (this.position = d.currentTime)
  onEnd = () => {
    this.paused = true
    this.position = this.duration
  }
  onPlayError = (err: unknown) => {
    console.error('PageVoicemail player error:', err)
    this.paused = true
    this.playFailed = true
  }

  load = async () => {
    this.failed = false
    const accountId = ctx.auth.signedInId
    try {
      const res = await ctx.pbx.getVoicemails()
      // Recents shows this count too: keep both the same
      ctx.call.setNewVoicemailCountOf(accountId, countNewVoicemails(res))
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
          if (this.openId === r.id) {
            this.openId = ''
            this.paused = true
          }
          void deleteVoicemailAudioFile(r.id)
        } catch (err) {
          // design chat-action-failed: what failed, then what to do
          RnAlert.error({
            message: intlDebug`Couldn’t delete the message`,
            note: intl`Check the connection, then try again.`,
            err: err as Error,
          })
        }
      },
    })

  renderPlayer = (r: VoicemailRow) => {
    const css = getCss()
    const total = this.duration || r.seconds
    const pct = total ? Math.min(1, this.position / total) : 0
    return (
      <>
        <View
          style={[css.Seek, css.SeekBox]}
          onLayout={e => (this.seekWidth = e.nativeEvent.layout.width)}
        >
          <RnTouchableOpacity
            activeOpacity={1}
            style={css.Seek}
            onPress={this.seek}
            accessibilityLabel={intl`Seek`}
          >
            <View style={css.Track}>
              <View style={[css.Fill, { width: `${pct * 100}%` }]} />
            </View>
          </RnTouchableOpacity>
        </View>
        <View style={css.Clock}>
          <RnText style={css.ClockText}>{playClock(this.position)}</RnText>
          <RnText style={css.ClockText}>{playClock(total)}</RnText>
        </View>
        {this.playFailed && (
          <View style={css.PlayLine}>
            <RnIcon
              path={mdiAlertCircleOutline}
              color={ctx.theme.t.missed}
              size={16}
              style={css.IconSmall}
            />
            <RnText style={[css.PlayLineText, css.PlayError]}>
              {intl`Could not play this message`}
            </RnText>
          </View>
        )}
        {this.inCall && (
          <View style={css.PlayLine}>
            <RnIcon
              path={mdiPhone}
              color={ctx.theme.t.text3}
              size={16}
              style={css.IconSmall}
            />
            <RnText style={css.PlayLineText}>
              {intl`Can’t play during a call`}
            </RnText>
          </View>
        )}
      </>
    )
  }

  renderRow = (r: VoicemailRow) => {
    const css = getCss()
    const t = ctx.theme.t
    const open = this.openId === r.id
    const playing = open && !this.paused
    return (
      <View style={[css.Card, open && css.CardOpen]}>
        <RnTouchableOpacity
          style={[css.Row, isStacked() && css.RowStacked, open && css.RowOpen]}
          onPress={() => this.open(r)}
          accessibilityLabel={r.name}
        >
          <View style={css.Av}>
            {isNumberName(r.name) ? (
              <RnIcon path={mdiAccount} color={t.text2} size={22} />
            ) : (
              <RnText
                maxFontSizeMultiplier={maxScale.avatar}
                style={css.AvText}
              >
                {monogram(r.name)}
              </RnText>
            )}
          </View>
          <View style={[css.Txt, isStacked() && css.TxtStacked]}>
            <View style={css.Name}>
              <RnText singleLine style={[css.NameText, open && css.NameOpen]}>
                {r.name}
              </RnText>
              {r.isNew && <View style={css.NewDot} />}
            </View>
            <RnText singleLine style={[css.Sub, open && css.SubOpen]}>
              {moment(r.time).format('H:mm')}
              {open ? '' : ` · ${r.length}`}
            </RnText>
          </View>
          {open ? (
            <RnTouchableOpacity
              style={[css.PlayBtn, this.inCall && css.Disabled]}
              disabled={this.inCall}
              accessibilityLabel={playing ? intl`Pause` : intl`Play`}
              onPress={() => (playing ? (this.paused = true) : this.play(r))}
            >
              {this.fetching ? (
                <ActivityIndicator size='small' color={t.action} />
              ) : (
                <RnIcon
                  path={playing ? mdiPause : mdiPlay}
                  color={t.action}
                  size={20}
                  style={css.Icon}
                />
              )}
            </RnTouchableOpacity>
          ) : (
            <View
              style={[
                css.PlayPill,
                isStacked() && css.PillStacked,
                this.inCall && css.Disabled,
              ]}
              accessible={false}
            >
              <RnIcon
                path={mdiPlay}
                color={t.action}
                size={16}
                style={css.IconSmall}
              />
              <RnText style={css.PlayPillText}>{intl`Play`}</RnText>
            </View>
          )}
        </RnTouchableOpacity>
        {open && this.renderPlayer(r)}
        {open && (
          <View style={css.Actions}>
            <RnTouchableOpacity
              style={css.Action}
              accessibilityLabel={intl`Call back`}
              onPress={() => ctx.call.startCall(r.number)}
            >
              <RnIcon
                path={mdiPhone}
                color={t.action}
                size={18}
                style={css.IconAction}
              />
              <RnText style={css.ActionText}>{intl`Call back`}</RnText>
            </RnTouchableOpacity>
            {r.isRecording ? (
              <RnTouchableOpacity
                style={[css.Action, !this.file && css.Disabled]}
                disabled={!this.file}
                accessibilityLabel={intl`Save`}
                onPress={() => this.save(r)}
              >
                <RnIcon
                  path={mdiOpenInNew}
                  color={t.action}
                  size={20}
                  style={css.IconAction}
                />
                <RnText style={css.ActionText}>{intl`Save`}</RnText>
              </RnTouchableOpacity>
            ) : (
              <RnTouchableOpacity
                style={css.Action}
                accessibilityLabel={intl`Delete`}
                onPress={() => this.delete(r)}
              >
                <RnIcon
                  path={mdiTrashCanOutline}
                  color={t.missed}
                  size={20}
                  style={css.IconAction}
                />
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
          // board v01-load-failed: one blue Try again button
          action={{
            label: intl`Try again`,
            onPress: this.retry,
            primary: true,
          }}
        />
      )
    }
    // board v01-recs: the name comes at render, the PBX user list may come after the load
    const rows = this.rows
      .filter(r => r.isRecording === this.recordingsTab)
      .map(r => ({
        ...r,
        name: voicemailName(r, n => getPbxName({ partyNumber: n })),
      }))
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
            <RnText subTitle style={[css.Day, !lastDay && css.DayFirst]}>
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
          <View style={css.Note}>
            <RnIcon
              path={mdiLock}
              color={ctx.theme.t.text3}
              size={14}
              style={css.IconLock}
            />
            <RnText style={css.NoteText}>
              {intl`Only your own calls. The sound is fetched when you tap Play.`}
            </RnText>
          </View>
        )}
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
        segmentAction={{
          icon: mdiVoicemail,
          label: intl`Call voicemail`,
          onPress: () => ctx.call.startCall('8'),
        }}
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
        {!!this.file && (
          <Video
            ref={v => {
              this.player = v
            }}
            source={{ uri: `file://${this.file}` }}
            style={getCss().Player}
            disableAudioSessionManagement={true}
            paused={this.paused || this.inCall}
            onLoad={this.onLoad}
            onProgress={this.onProgress}
            onEnd={this.onEnd}
            onError={this.onPlayError}
            progressUpdateInterval={250}
          />
        )}
      </Layout>
    )
  }
}
