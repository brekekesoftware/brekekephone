import { uniqBy } from 'lodash'
import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlphaPCircle } from '#/assets/icons'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { Duration } from '#/stores/timerStore'
import { glyphMid } from '#/utils/glyphMid'

const getCss = themed(t =>
  StyleSheet.create({
    Help: {
      paddingHorizontal: 16,
      paddingBottom: 8,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      // the design's .top rule: only the Brekeke style draws it
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    Grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      padding: 10,
    },
    Cell: {
      width: '50%',
      padding: 6,
    },
    Slot: {
      flexGrow: 1,
      minHeight: 96,
      padding: 15,
      borderRadius: t.radiusLg,
      borderWidth: 1,
      borderColor: t.lineStrong,
      backgroundColor: t.bg,
    },
    SlotBusy: {
      borderColor: t.surface,
      backgroundColor: t.surface,
    },
    Num: {
      color: t.action,
      fontSize: 30,
      lineHeight: 30,
      fontWeight: 'bold',
      ...glyphMid(t, 30, 30),
    },
    NumBusy: {
      color: t.text3,
    },
    Free: {
      marginTop: 4,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
    },
    Name: {
      marginTop: 4,
      color: t.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Time: {
      marginTop: 4,
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
      fontVariant: ['tabular-nums'],
    },
  }),
)

@observer
export class PageCallParks extends Component<{
  ongoing: boolean
}> {
  prevId?: string

  componentDidMount() {
    this.componentDidUpdate()
  }
  componentDidUpdate = () => {
    if (!this.props.ongoing) {
      return
    }
    const oc = ctx.call.getOngoingCall()
    if (this.prevId && this.prevId !== oc?.id) {
      ctx.nav.backToPageCallManage()
    }
    this.prevId = oc?.id
  }

  park = async (park: string, slot: number) => {
    if (!this.props.ongoing) {
      await ctx.call.startParkPickupCall(park)
      return
    }
    const oc = ctx.call.getOngoingCall()
    if (await oc?.park(park)) {
      ctx.call.setParkCaller(
        park,
        oc?.getDisplayName() || oc?.partyNumber || '',
      )
      ctx.toast.success(intl`Parked on ${slot}`)
    }
  }

  render() {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return null
    }

    const arr =
      ca.parks?.map((p, i) => ({
        park: p,
        name: ca.parkNames?.[i] || '',
      })) || []
    const parks = uniqBy(arr, 'park')

    const cp2 = this.props.ongoing
    const oc = ctx.call.getOngoingCall() // trigger componentDidUpdate
    const css = getCss()

    return (
      <Layout
        backLabel={cp2 ? oc?.getDisplayName() : undefined}
        menu={cp2 ? undefined : 'keypad'}
        onBack={cp2 ? ctx.nav.backToPageCallManage : undefined}
        subMenu={cp2 ? undefined : 'parks'}
        title={intl`Park`}
        // the help line belongs to the title; its own rule is under it
        // (no park number: no help line, so the header keeps its rule, board park-none)
        noTopRule={!!parks.length}
      >
        {parks.length ? (
          <RnText style={css.Help}>
            {intl`Tap a free number to park the call. Anyone can pick it up by that number.`}
          </RnText>
        ) : (
          <EmptyState
            icon={mdiAlphaPCircle}
            title={intl`No park number`}
            help={intl`This account has no park number. Your admin can add one.`}
          />
        )}
        <View style={css.Grid}>
          {parks.map((p, i) => {
            const since = ctx.call.parkNumbers[p.park]
            // park mode: available when slot is empty
            // pickup mode: available when slot is occupied
            const available = cp2 ? !since : !!since
            return (
              <View key={p.park} style={css.Cell}>
                <RnTouchableOpacity
                  disabled={!available}
                  onPress={() => this.park(p.park, i + 1)}
                  style={[css.Slot, !!since && css.SlotBusy]}
                >
                  <RnText style={[css.Num, !!since && css.NumBusy]}>
                    {i + 1}
                  </RnText>
                  {since ? (
                    <>
                      <RnText numberOfLines={2} style={css.Name}>
                        {ctx.call.parkCallers[p.park] || p.name || p.park}
                      </RnText>
                      <Duration style={css.Time}>{since}</Duration>
                    </>
                  ) : (
                    <RnText singleLine style={css.Free}>
                      {intl`Free`}
                    </RnText>
                  )}
                </RnTouchableOpacity>
              </View>
            )
          })}
        </View>
      </Layout>
    )
  }
}
