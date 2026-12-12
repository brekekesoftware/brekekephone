import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { Layout } from '#/components/Layout'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { aiTotal } from '#/stores/aiStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'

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
    Model: { flexDirection: 'row', alignItems: 'center' },
    ModelText: { flex: 1 },
    Name: { color: t.text, fontWeight: '600', fontSize: 16 },
    Info: { color: t.text3, fontSize: 14 },
    Ok: { marginLeft: 12, color: t.action, fontWeight: '600', fontSize: 14 },
    Action: {
      marginLeft: 12,
      color: t.action,
      fontWeight: '600',
      fontSize: 16,
    },
    ActionBox: { height: 48, justifyContent: 'center' },
    Danger: { color: t.missed, fontWeight: '600', fontSize: 16 },
    Bar: {
      height: 4,
      marginTop: 12,
      borderRadius: 2,
      backgroundColor: t.line,
      overflow: 'hidden',
    },
    BarFill: { height: 4, backgroundColor: t.action },
    Help: { color: t.text3, fontSize: 12, lineHeight: 18, marginTop: 8 },
    Use: {
      flexDirection: 'row',
      paddingVertical: 6,
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    UseFirst: { marginTop: 12 },
    UseKey: {
      width: 120,
      marginRight: 8,
      color: t.text,
      fontWeight: '600',
      fontSize: 14,
    },
    UseText: { flex: 1, color: t.text2, fontSize: 14 },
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
    },
    SetLabel: { flex: 1, color: t.text, fontSize: 16, fontWeight: '500' },
    SetCount: { marginRight: 15, color: t.text2, fontSize: 14 },
    DeleteAll: { height: 48, justifyContent: 'center' },
    DeleteModel: {
      alignSelf: 'flex-start',
      height: 48,
      marginHorizontal: 16,
      justifyContent: 'center',
    },
  }),
)

const gb = (n: number) => (n / 1e9).toFixed(1)

@observer
export class PageSettingsAi extends Component {
  getInfo = () => {
    const { state, wait, done, secondsLeft } = ctx.ai
    if (state === 'downloading') {
      return secondsLeft
        ? intl`${gb(done)} of 1.4 GB · about ${Math.ceil(secondsLeft / 60)} min left`
        : intl`${gb(done)} of 1.4 GB`
    }
    if (state === 'waiting') {
      return wait === 'call'
        ? intl`Paused during the call`
        : wait === 'wifi'
          ? intl`Waiting for Wi-Fi`
          : wait === 'retry'
            ? intl`Trying again soon`
            : intl`${gb(done)} of 1.4 GB`
    }
    if (state === 'failed') {
      return wait === 'space'
        ? intl`Not enough space (needs ${gb(aiTotal - done + 2e8)} GB free)`
        : intl`Download failed`
    }
    return intl`LFM3 Omni · 1.4 GB`
  }
  renderAction = () => {
    const css = getCss()
    const { state } = ctx.ai
    if (state === 'ready') {
      return <RnText style={css.Ok}>{intl`Ready`}</RnText>
    }
    const busy = state === 'downloading' || state === 'waiting'
    return (
      <RnTouchableOpacity
        onPress={busy ? ctx.ai.cancel : ctx.ai.download}
        style={css.ActionBox}
      >
        <RnText style={css.Action}>
          {busy
            ? intl`Cancel`
            : state === 'failed'
              ? intl`Try again`
              : intl`Download`}
        </RnText>
      </RnTouchableOpacity>
    )
  }
  render() {
    const css = getCss()
    const { state, done } = ctx.ai
    const busy = state === 'downloading' || state === 'waiting'
    const uses = [
      [intl`Captions`, intl`In a call, tap Captions.`],
      [intl`Call summary`, intl`On a call's page.`],
      [intl`Business card`, intl`Phonebook › New entry.`],
      [intl`Reply hints`, intl`In a chat, above the text box.`],
    ]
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
              <RnText style={css.Info}>{this.getInfo()}</RnText>
            </View>
            {this.renderAction()}
          </View>
          {busy && (
            <View style={css.Bar}>
              <View
                style={[css.BarFill, { width: `${(done * 100) / aiTotal}%` }]}
              />
            </View>
          )}
          <RnText style={css.Help}>
            {busy
              ? intl`Wi-Fi only. Calls still come in; the download pauses during a call and goes on after it.`
              : intl`What you say and show is never sent out. The model is loaded only while you use it, so the app stays light and calls still come in.`}
          </RnText>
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
            <RnTouchableOpacity
              onPress={ctx.ai.deleteSummaries}
              style={css.DeleteAll}
            >
              <RnText style={css.Danger}>{intl`Delete all`}</RnText>
            </RnTouchableOpacity>
          </View>
        )}
        {state === 'ready' && (
          <RnTouchableOpacity
            onPress={ctx.ai.deleteModel}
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
