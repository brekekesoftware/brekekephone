import { observer } from 'mobx-react'
import type { FC } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlert, mdiClose } from '#/assets/icons'
import { RnIcon, RnImageVideoLoader, RnText } from '#/components/Rn'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import type { ChatFile } from '#/stores/chatStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { formatBytes } from '#/utils/formatBytes'
import { shortFileName } from '#/utils/shortFileName'

// design .pic .x: × on the tile stops it; .fmeta: name · size · state under a tile still sending or stopped
const getCss = themed(t =>
  StyleSheet.create({
    Me: { alignItems: 'flex-end' },
    X: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.bg,
    },
    Meta: { marginTop: 4, color: t.text3, fontSize: 12, lineHeight: 18 },
    Struck: { textDecorationLine: 'line-through' },
    // design chat-photo-save-failed (.fmeta.in): warn icon, name · why, Try again
    Warn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    WarnText: { flexShrink: 1, color: t.text3, fontSize: 12, lineHeight: 18 },
    Retry: { height: 24, paddingHorizontal: 4, justifyContent: 'center' },
    RetryText: { color: t.action, fontSize: 12, fontWeight: '600' },
  }),
)

export const ItemImageVideoChat: FC<ChatFile> = observer(p => {
  const css = getCss()
  const isStopped = p.state === 'stopped'
  const isFailed = p.state === 'failure'
  const isDisableCancel = isStopped || p.state === 'success' || isFailed
  const showMeta = isStopped || isFailed || (!p.incoming && !isDisableCancel)
  // came, but the copy on this phone failed (chatStore.download save 'failure')
  const saveFailed = p.save === 'failure' && !isStopped && !isFailed

  const onCancelFile = () => {
    ctx.uc.rejectFile(p).catch(onRejectFileFailure)
  }
  const onRejectFileFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t decline the file`, err)
  }
  return (
    <View style={!p.incoming && css.Me}>
      <View>
        <RnImageVideoLoader {...p} />
        {!isDisableCancel && (
          <RnTouchableOpacity
            accessibilityLabel={intl`Cancel`}
            onPress={onCancelFile}
            style={css.X}
          >
            <RnIcon path={mdiClose} color={ctx.theme.t.text} size={16} />
          </RnTouchableOpacity>
        )}
      </View>
      {showMeta && (
        <RnText numberOfLines={1} style={css.Meta}>
          <RnText style={[css.Meta, isDisableCancel && css.Struck]}>
            {shortFileName(p.name)}
          </RnText>
          {isDisableCancel
            ? ` · ${isFailed ? intl`Not sent` : intl`stopped`}`
            : ` · ${formatBytes(p.size || 0, 1).replace(/(\d)([A-Z])/, '$1 $2')} · ${intl`sending`}`}
        </RnText>
      )}
      {saveFailed && (
        <View style={css.Warn}>
          <RnIcon
            path={mdiAlert}
            color={ctx.theme.t.warn}
            size={14}
            style={{ flexGrow: 0 }}
          />
          <RnText numberOfLines={2} style={css.WarnText}>
            {`${shortFileName(p.name)} · ${intl`Couldn’t save it on this phone`}`}
          </RnText>
          <RnTouchableOpacity
            onPress={() => ctx.chat.download({ ...p })}
            style={css.Retry}
          >
            <RnText style={css.RetryText}>{intl`Try again`}</RnText>
          </RnTouchableOpacity>
        </View>
      )}
    </View>
  )
})
