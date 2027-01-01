import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiPhoneForward } from '#/assets/icons'
import { Avatar } from '#/components/Avatar'
import { HeldCallCard } from '#/components/HeldCallCard'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'
import { boxHeight } from '#/utils/largeFont'

const getCss = themed(t =>
  StyleSheet.create({
    Outer: {
      flex: 1,
      alignSelf: 'stretch',
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 24,
      backgroundColor: t.bg,
    },
    Party: {
      alignItems: 'center',
      marginTop: 32,
    },
    PartyAvatar: {
      width: 96,
      height: 96,
      marginBottom: 16,
    },
    PartyName: {
      color: t.text,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: 'bold',
    },
    PartySub: {
      marginTop: 6,
      color: t.text3,
      fontSize: 16,
    },
    PartyTime: {
      marginTop: 8,
      color: t.text2,
      fontSize: 16,
    },
    Space: {
      flex: 1,
    },
    Primary: {
      ...boxHeight(48),
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 'auto',
    },
    PrimaryText: {
      marginLeft: 8,
      color: t.onAccent,
      fontSize: 16,
      fontWeight: '600',
    },
    // design .acts.col: 0.75rem gaps, help 0.75rem/1.5 with 0.5rem more below
    Help: {
      marginTop: 12,
      marginBottom: 20,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
    },
    Row: {
      flexDirection: 'row',
    },
    Outline: {
      flex: 1,
      ...boxHeight(48),
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.lineStrong,
      borderRadius: t.btnRadius,
      backgroundColor: t.bg,
    },
    OutlineGap: {
      width: 12,
    },
    OutlineText: {
      color: t.action,
      fontSize: 16,
      fontWeight: '600',
    },
  }),
)

@observer
export class PageCallTransferAttend extends Component {
  prevId?: string
  startedAt = Date.now()

  state = {
    phoneappliSource: {
      avatar: '',
      username: '',
    },
    phoneappliTarget: {
      avatar: '',
      username: '',
    },
  }

  getPhoneappliInfo = async () => {
    if (!ctx.auth.phoneappliEnabled()) {
      return
    }
    const oc = ctx.call.getOngoingCall()
    if (!oc) {
      return
    }
    try {
      const ca = ctx.auth.getCurrentAccount()
      if (!ca) {
        return
      }
      const { pbxTenant, pbxUsername } = ca
      const rs = await ctx.pbx.getPhoneappliContact(
        pbxTenant,
        pbxUsername,
        oc.partyNumber,
      )
      const phoneappliSource = {
        avatar: rs?.image_url,
        username: rs?.display_name,
      }
      const rt = await ctx.pbx.getPhoneappliContact(
        pbxTenant,
        pbxUsername,
        oc.transferring,
      )
      const phoneappliTarget = {
        avatar: rt?.image_url,
        username: rt?.display_name,
      }
      this.setState({ phoneappliSource, phoneappliTarget })
    } catch (err) {
      console.error(err)
      return
    }
  }

  componentDidMount() {
    this.getPhoneappliInfo()
    this.componentDidUpdate()
  }
  componentDidUpdate = () => {
    const oc = ctx.call.getOngoingCall()
    if (this.prevId && this.prevId !== oc?.id) {
      ctx.nav.backToPageCallManage()
    }
    this.prevId = oc?.id
  }

  resolveMatch = (id: string, tenant?: string) => {
    const ucUser = ctx.contact.getUcUserById(id) || {}
    // all-users mode has no buddy list: take the UC image by id, like the call page
    const ucImage =
      ctx.auth.getCurrentAccount()?.ucEnabled && tenant
        ? ctx.call.getOriginalUserImageUrl(tenant, id)
        : ''
    return {
      avatar: ucUser.avatar || ucImage,
      number: id,
    }
  }

  render() {
    const oc = ctx.call.getOngoingCall()
    if (!oc) {
      return null
    }
    const css = getCss()
    const t = ctx.theme.t
    const usertarget = this.resolveMatch(oc.transferring, oc.pbxTenant)
    const { phoneappliSource, phoneappliTarget } = this.state
    const targetName =
      phoneappliTarget.username ||
      getPbxName({ partyNumber: oc.transferring }) ||
      oc.transferring
    return (
      <View style={css.Outer}>
        <HeldCallCard
          name={phoneappliSource.username || oc.getDisplayName()}
          sub={intl`On hold, waiting`}
          since={oc.heldAt || this.startedAt}
        />
        <View style={css.Party}>
          <Avatar
            source={{ uri: phoneappliTarget.avatar || usertarget?.avatar }}
            style={css.PartyAvatar}
          />
          <RnText title center numberOfLines={2} style={css.PartyName}>
            {targetName}
          </RnText>
          {targetName !== oc.transferring && (
            <RnText center style={css.PartySub}>
              {/* design: number · note, like the person's row in Contacts */}
              {[
                oc.transferring,
                ctx.contact.getUcUserById(oc.transferring)?.statusText,
              ]
                .filter(Boolean)
                .join(' · ')}
            </RnText>
          )}
          <Duration center style={css.PartyTime}>
            {this.startedAt}
          </Duration>
        </View>
        <View style={css.Space} />
        <RnTouchableOpacity
          onPress={() => ctx.sip.hangupSession(oc.id)}
          style={css.Primary}
        >
          <RnIcon
            path={mdiPhoneForward}
            color={t.onAccent}
            size={20}
            style={css.PrimaryIcon}
          />
          <RnText style={css.PrimaryText}>
            {/* own key (empty $0) so Japanese can say 転送する here, 転送 on the call button */}
            {intl`Transfer${''}`}
          </RnText>
        </RnTouchableOpacity>
        <RnText style={css.Help}>
          {intl`The caller is connected to ${targetName}. You leave the call.`}
        </RnText>
        <View style={css.Row}>
          <RnTouchableOpacity
            onPress={() => {
              oc.conferenceTransferring()
              ctx.nav.backToPageCallManage()
            }}
            style={css.Outline}
          >
            <RnText style={css.OutlineText}>{intl`Talk with all 3`}</RnText>
          </RnTouchableOpacity>
          <View style={css.OutlineGap} />
          <RnTouchableOpacity
            onPress={() => {
              oc.stopTransferring()
              ctx.nav.backToPageCallManage()
            }}
            style={css.Outline}
          >
            <RnText style={css.OutlineText}>{intl`Back to caller`}</RnText>
          </RnTouchableOpacity>
        </View>
      </View>
    )
  }
}
