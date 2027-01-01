import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlertCircle } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { aiTotal } from '#/stores/aiStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { boxHeight, isLarge } from '#/utils/largeFont'

const getCss = themed(t =>
  StyleSheet.create({
    Card: {
      marginHorizontal: 16,
      marginBottom: 12,
      padding: 16,
      borderRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      ...(t.cardRing ? { borderWidth: 1, borderColor: t.line } : {}),
    },
    // large font: the model's action goes under its name and size
    Model: isLarge()
      ? { alignItems: 'flex-start', rowGap: 8 }
      : { flexDirection: 'row', alignItems: 'center' },
    ModelText: isLarge() ? { alignSelf: 'stretch' } : { flex: 1 },
    Name: { color: t.text, fontWeight: '600', fontSize: 16 },
    Info: { flexShrink: 1, color: t.text3, fontSize: 14 },
    Ok: {
      marginLeft: isLarge() ? 0 : 12,
      color: t.action,
      fontWeight: '600',
      fontSize: 14,
    },
    Action: {
      marginLeft: isLarge() ? 0 : 12,
      color: t.action,
      fontWeight: '600',
      fontSize: 16,
    },
    ActionBox: { ...boxHeight(48), justifyContent: 'center' },
    Danger: { color: t.missed, fontWeight: '600', fontSize: 16 },
    Bar: {
      height: 4,
      marginTop: 12,
      borderRadius: 2,
      backgroundColor: t.line,
      overflow: 'hidden',
    },
    BarFill: { height: 4, backgroundColor: t.action },
    // design: a waiting download stops and turns grey
    BarWait: { backgroundColor: t.text3 },
    InfoRow: { flexDirection: 'row', alignItems: 'center' },
    // RnIcon has flex: 1: without a fixed width the icon took half the line (Samsung)
    Warn: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 16,
      width: 16,
      marginRight: 4,
      color: t.warn,
    },
    Primary: {
      ...boxHeight(48),
      paddingHorizontal: 12,
      marginTop: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    Help: { color: t.text3, fontSize: 12, lineHeight: 18, marginTop: 8 },
    Use: {
      // large font: what it is used for goes over the words about it
      flexDirection: isLarge() ? 'column' : 'row',
      paddingVertical: 6,
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    UseFirst: { marginTop: 12 },
    UseKey: {
      // design .uses li: the name starts at the top beside a two-line text
      alignSelf: 'flex-start',
      width: isLarge() ? undefined : 120,
      marginRight: 8,
      color: t.text,
      fontWeight: '600',
      fontSize: 14,
    },
    UseText: { flex: isLarge() ? undefined : 1, color: t.text2, fontSize: 14 },
    // design .setrow: Saved summaries, their count, Delete all
    SetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      marginTop: 12,
      marginHorizontal: 16,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
      // large font: label, count and Delete all go under each other
      ...(isLarge()
        ? {
            flexDirection: 'column',
            alignItems: 'flex-start',
            paddingVertical: 6,
          }
        : null),
    },
    SetLabel: {
      flex: isLarge() ? undefined : 1,
      color: t.text,
      fontSize: 16,
      fontWeight: '500',
    },
    SetCount: { marginRight: 15, color: t.text2, fontSize: 14 },
    DeleteAll: { ...boxHeight(48), justifyContent: 'center' },
    DeleteModel: {
      alignSelf: 'flex-start',
      ...boxHeight(48),
      marginHorizontal: 16,
      justifyContent: 'center',
    },
  }),
)

const gb = (n: number) => (n / 1e9).toFixed(1)

@observer
export class PageSettingsAi extends Component {
  confirmDeleteSummaries = () =>
    RnAlert.prompt({
      title: intl`Delete all saved summaries?`,
      message: intl`They cannot be brought back.`,
      confirmText: intl`Delete all`,
      danger: true,
      dismissText: intl`Cancel`,
      onConfirm: ctx.ai.deleteSummaries,
    })
  confirmDeleteModel = () =>
    RnAlert.prompt({
      title: intl`Delete the AI model?`,
      message: intl`To use AI again, you need to download it again (1.4 GB).`,
      greedy: true,
      confirmText: intl`Delete`,
      danger: true,
      dismissText: intl`Cancel`,
      onConfirm: ctx.ai.deleteModel,
    })
  getInfo = () => {
    const { state, wait, done, secondsLeft } = ctx.ai
    if (state === 'downloading') {
      return secondsLeft
        ? intl`${gb(done)} of 1.4 GB · about ${Math.ceil(secondsLeft / 60)} min left`
        : intl`${gb(done)} of 1.4 GB`
    }
    if (state === 'waiting') {
      // design: the reason in the same line as the size
      const why =
        wait === 'call'
          ? intl`Paused during the call`
          : wait === 'wifi'
            ? intl`Waiting for Wi-Fi`
            : wait === 'retry'
              ? intl`Trying again soon`
              : ''
      const size = intl`${gb(done)} of 1.4 GB`
      return why ? `${why} · ${size}` : size
    }
    if (state === 'failed') {
      return wait === 'space'
        ? intl`Not enough space (needs ${gb(aiTotal - done + 2e8)} GB free)`
        : `${intl`Download failed`} · ${intl`${gb(done)} of 1.4 GB`}`
    }
    return intl`LFM3 Omni · 1.4 GB`
  }
  renderAction = () => {
    const css = getCss()
    const { state } = ctx.ai
    if (state === 'ready') {
      return <RnText style={css.Ok}>{intl`Ready`}</RnText>
    }
    if (state !== 'downloading' && state !== 'waiting') {
      return null
    }
    return (
      <RnTouchableOpacity onPress={ctx.ai.cancel} style={css.ActionBox}>
        <RnText style={css.Action}>{intl`Cancel`}</RnText>
      </RnTouchableOpacity>
    )
  }
  render() {
    const css = getCss()
    const { state, done, wait } = ctx.ai
    const busy = state === 'downloading' || state === 'waiting'
    // design settings-ai-none / -failed: the next step is the one big button
    const big = state === 'none' || state === 'failed'
    const names = {
      captions: [intl`Captions`, intl`In a call, tap Captions.`],
      summary: [intl`Call summary`, intl`On a call's page.`],
      card: [intl`Business card`, intl`Phonebook › New entry.`],
      reply: [intl`Reply hints`, intl`In a chat, above the text box.`],
    }
    const uses = ctx.ai.uses().map(u => names[u])
    return (
      <Layout
        description={intl`AI on this phone`}
        backLabel={intl`Settings`}
        menu='settings'
        onBack={ctx.nav.backToPageSettings}
        subMenu='ai'
        title={intl`AI on this phone`}
      >
        <View style={css.Card}>
          <View style={css.Model}>
            <View style={css.ModelText}>
              <RnText style={css.Name}>{intl`AI model`}</RnText>
              <View style={css.InfoRow}>
                {state === 'failed' && (
                  <RnIcon
                    path={mdiAlertCircle}
                    size={16}
                    color={css.Warn.color}
                    style={css.Warn}
                  />
                )}
                <RnText style={css.Info}>{this.getInfo()}</RnText>
              </View>
            </View>
            {this.renderAction()}
          </View>
          {busy && (
            <View style={css.Bar}>
              <View
                style={[
                  css.BarFill,
                  state === 'waiting' && css.BarWait,
                  { width: `${(done * 100) / aiTotal}%` },
                ]}
              />
            </View>
          )}
          <RnText style={css.Help}>
            {busy
              ? intl`Wi-Fi only. Calls still come in; the download pauses during a call and goes on after it.`
              : state === 'failed'
                ? wait === 'space'
                  ? gb(done) !== '0.0'
                    ? intl`Free up space on this phone, then try again. The ${gb(done)} GB already done is kept.`
                    : intl`Free up space on this phone, then try again.`
                  : gb(done) !== '0.0'
                    ? intl`It stopped after 3 tries. Check the Wi-Fi, then try again; the ${gb(done)} GB already done is kept.`
                    : intl`It stopped after 3 tries. Check the Wi-Fi, then try again.`
                : intl`What you say and show is never sent out. The model is loaded only while you use it, so the app stays light and calls still come in.`}
          </RnText>
          {big && (
            <RnTouchableOpacity onPress={ctx.ai.download} style={css.Primary}>
              <RnText style={css.PrimaryText}>
                {state === 'failed' ? intl`Try again` : intl`Download (1.4 GB)`}
              </RnText>
            </RnTouchableOpacity>
          )}
          {uses.map(([k, text], i) => (
            <View key={k} style={[css.Use, i === 0 && css.UseFirst]}>
              <RnText style={css.UseKey}>{k}</RnText>
              <RnText style={css.UseText}>{text}</RnText>
            </View>
          ))}
        </View>
        {state === 'ready' && ctx.ai.canCaption && (
          <View style={css.SetRow}>
            <RnText style={css.SetLabel}>{intl`Saved summaries`}</RnText>
            <RnText style={css.SetCount}>
              {Object.keys(ctx.ai.summaries).length}
            </RnText>
            {/* nothing to delete: no button that asks to delete nothing */}
            {Object.keys(ctx.ai.summaries).length > 0 && (
              <RnTouchableOpacity
                onPress={this.confirmDeleteSummaries}
                style={css.DeleteAll}
              >
                <RnText style={css.Danger}>{intl`Delete all`}</RnText>
              </RnTouchableOpacity>
            )}
          </View>
        )}
        {state === 'ready' && (
          <RnTouchableOpacity
            onPress={this.confirmDeleteModel}
            style={css.DeleteModel}
          >
            <RnText style={css.Danger}>
              {intl`Delete AI model (frees 1.4 GB)`}
            </RnText>
          </RnTouchableOpacity>
        )}
      </Layout>
    )
  }
}
