import { observer } from 'mobx-react'
import type { FC } from 'react'
import { StyleSheet, View } from 'react-native'

import { PeerAvatar } from '#/components/PeerAvatar'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { isStacked, tall } from '#/utils/largeFont'

// A54 (T2): one open group invite in Contacts > Chat > Invites: group name,
// 'Invited by {who}', Decline and Join. The row body is not a tap target.
const css = StyleSheet.create({
  Row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  // no left margin: PeerAvatar (size 40) brings the 12px gap, as in the Chats rows below
  Info: { flex: 1, minWidth: 0 },
  Name: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  Sub: { fontSize: 14, lineHeight: 20 },
  // 12 from the name, 6 between the buttons, as the board. Android measures the
  // dots of a cut line with the system font and draws them with the design font,
  // so a cut name runs about 5 past its box: 6 more keeps it clear of Decline.
  Pair: { flexDirection: 'row', gap: 6, marginLeft: isAndroid ? 18 : 12 },
  // large font: Decline and Join go under the name
  Row__stacked: { flexWrap: 'wrap' },
  Pair__stacked: {
    width: '100%',
    justifyContent: 'flex-end',
    marginTop: 6,
    marginLeft: 0,
  },
  Btn: {
    height: 36,
    // the board draws the edge inside its 12
    paddingHorizontal: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  BtnLabel: { fontSize: 14, fontWeight: '600' },
})

export const ChatInviteRow: FC<{ id: string }> = observer(({ id }) => {
  const g = ctx.chat.getGroupById(id)
  if (!g) {
    return null
  }
  const t = ctx.theme.t
  const who =
    (g.inviter && (ctx.contact.getUcUserById(g.inviter)?.name || g.inviter)) ||
    ''
  const busy = ctx.chat.isJoining(id)
  const name = g.name || who || intl`Group chat`
  return (
    <View
      style={[css.Row, isStacked() && css.Row__stacked]}
      testID={`invite-row-${id}`}
    >
      <PeerAvatar name={name} group size={40} />
      <View style={css.Info}>
        <RnText numberOfLines={1} style={[css.Name, { color: t.text }]}>
          {name}
        </RnText>
        {!!who && (
          <RnText numberOfLines={1} style={[css.Sub, { color: t.text3 }]}>
            {intl`Invited by ${who}`}
          </RnText>
        )}
      </View>
      <View style={[css.Pair, isStacked() && css.Pair__stacked]}>
        <RnTouchableOpacity
          disabled={busy}
          style={[
            css.Btn,
            tall(36, 4),
            {
              borderRadius: t.btnRadius,
              borderColor: t.lineStrong,
              opacity: busy ? 0.4 : 1,
            },
          ]}
          onPress={() => ctx.chat.declineInvite(id)}
          testID={`invite-decline-${id}`}
        >
          <RnText style={[css.BtnLabel, { color: t.action }]}>
            {intl`Decline`}
          </RnText>
        </RnTouchableOpacity>
        <RnTouchableOpacity
          disabled={busy}
          style={[
            css.Btn,
            tall(36, 4),
            {
              borderRadius: t.btnRadius,
              borderColor: t.accent,
              backgroundColor: t.accent,
            },
          ]}
          onPress={() => ctx.chat.joinInvite(id)}
          testID={`invite-join-${id}`}
        >
          <RnText style={[css.BtnLabel, { color: t.onAccent }]}>
            {busy ? intl`Joining…` : intl`Join`}
          </RnText>
        </RnTouchableOpacity>
      </View>
    </View>
  )
})
