import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'

import { mdiAccountGroup } from '#/assets/icons'
import { SectionTitle, UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout, LayoutFlatList } from '#/components/Layout'
import { RnText, RnTextInput, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { themed } from '#/stores/themeStore'
import { actsBtn, actsHeight, actsPadBottom, actsTop } from '#/utils/actsPad'
import { fieldFocus } from '#/utils/fieldFocus'
import { boxHeight, isLarge } from '#/utils/largeFont'

// design chat-group-new: the name field (label inside when empty, small above when typed),
// members with round ticks and how many are chosen, the primary button at the bottom
// home bar inset; the root view already pads it (RootView InsetView)
const homeInset = initialWindowMetrics?.insets.bottom ?? 0

const getCss = themed(t =>
  StyleSheet.create({
    // design .top: the field sits in the head, 0.5rem above the head's rule
    Top: {
      paddingBottom: 8,
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    Field: {
      minHeight: 56,
      marginHorizontal: 16,
      paddingHorizontal: 12,
      paddingVertical: 8,
      justifyContent: 'center',
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    // design app-keyboard: the field being typed in shows it (like My status)
    FieldIn: fieldFocus(t, 12, 8),
    Label: { color: t.text3, fontSize: 12, lineHeight: 17, marginBottom: 2 },
    Input: { color: t.text, fontSize: 16, lineHeight: 22, padding: 0 },
    // design .main > .acts: 0.75rem above, button ends 2rem above the screen edge
    Bottom: {
      paddingTop: actsTop,
      paddingHorizontal: 16,
      paddingBottom: actsPadBottom(homeInset),
    },
    Primary: {
      ...boxHeight(actsBtn),
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    // the whole width: Android may measure a label too narrow after a re-render.
    // large font: two lines of a label stay centred
    PrimaryText: {
      alignSelf: 'stretch',
      textAlign: 'center',
      color: t.onAccent,
      fontSize: 16,
      fontWeight: '600',
    },
    // design .acts.col .help: why the button is off, centred 0.5rem above it
    Help: {
      marginBottom: 8,
      textAlign: 'center',
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    HelpInList: {
      marginTop: 8,
      marginHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    Off: { opacity: 0.4 },
  }),
)

export const bottomBtnHeight = actsHeight(homeInset)
// the help line above the button: 18 + 8 below it
export const bottomBtnHelpHeight = 26
export const BottomBtn = observer(
  (p: {
    label: string
    onPress(): void
    off?: boolean
    help?: string
    // large font: the button grows, so the page leaves the room it takes
    onHeight?(height: number): void
  }) => {
    const css = getCss()
    return (
      <View
        onLayout={
          isLarge() ? e => p.onHeight?.(e.nativeEvent.layout.height) : undefined
        }
        style={[
          css.Bottom,
          {
            paddingBottom: actsPadBottom(
              homeInset,
              RnKeyboard.isKeyboardShowing,
            ),
          },
        ]}
      >
        {!!p.help && <RnText style={css.Help}>{p.help}</RnText>}
        <RnTouchableOpacity onPress={p.onPress} disabled={p.off}>
          {/* Android fades the label apart from its button without this, so it was hard to read */}
          <View
            needsOffscreenAlphaCompositing
            style={[css.Primary, p.off && css.Off]}
          >
            <RnText style={css.PrimaryText}>{p.label}</RnText>
          </View>
        </RnTouchableOpacity>
      </View>
    )
  },
)

@observer
export class PageChatGroupCreate extends Component {
  state: {
    name: string
    members: string[]
    typing: boolean
    footerHeight: number
  } = {
    name: '',
    members: [],
    typing: false,
    footerHeight: 0,
  }

  render() {
    const css = getCss()
    // board chat-group-new-noname: Create group is off until a name, one line says why
    const noName = !this.state.name.trim()
    // large font: the fields over the list are its first row, so the list has room
    const large = isLarge()
    const any = !!ctx.contact.ucUsers.length
    const help = noName
      ? intl`Type a group name to create the group.`
      : undefined
    const top = (
      <>
        <View style={css.Top}>
          <View style={[css.Field, this.state.typing && css.FieldIn]}>
            {!!this.state.name && (
              <RnText style={css.Label}>{intl`Group name`}</RnText>
            )}
            <RnTextInput
              onChangeText={this.setName}
              onFocus={() => this.setState({ typing: true })}
              onBlur={() => this.setState({ typing: false })}
              placeholder={intl`Group name`}
              placeholderTextColor={css.Label.color}
              style={css.Input}
              value={this.state.name}
            />
          </View>
        </View>
        {large && !!help && <RnText style={css.HelpInList}>{help}</RnText>}
        <SectionTitle
          title={intl`Members`}
          count={intl`${this.state.members.length} chosen`}
        />
      </>
    )
    const none = (
      // board chat-group-new-empty: no one to pick; Create group stays on
      <EmptyState
        icon={mdiAccountGroup}
        title={intl`No colleagues to add`}
        help={intl`You can create the group now and invite people later from its menu.`}
      />
    )
    return (
      <Layout
        fabRender={() => (
          <BottomBtn
            label={intl`Create group`}
            onPress={this.create}
            off={noName}
            // large font: the line is in the list, over the button it left no room
            help={large ? undefined : help}
            onHeight={footerHeight => this.setState({ footerHeight })}
          />
        )}
        fabHeight={
          (large && this.state.footerHeight) ||
          bottomBtnHeight + (help && !large ? bottomBtnHelpHeight : 0)
        }
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        topInList
        onBack={ctx.nav.backToPageChatRecents}
        backLabel={intl`Contacts`}
        title={intl`New group chat`}
        noTopRule
      >
        {!large && top}
        {large || any ? (
          <LayoutFlatList
            ListHeaderComponent={large ? top : undefined}
            ListEmptyComponent={large && !any ? none : undefined}
            data={ctx.contact.ucUsers}
            extraData={this.state.members}
            keyExtractor={u => u.id}
            // without it, with the group name keyboard open, the first tap on a member only closes the keyboard
            keyboardShouldPersistTaps='always'
            renderItem={({ item: u }) => (
              <RnTouchableOpacity onPress={() => this.toggleBuddy(u.id)}>
                <UserItem
                  id={u.id}
                  name={u.name}
                  avatar={u.avatar}
                  isSelection
                  checkRight
                  isSelected={this.state.members.includes(u.id)}
                  onSelect={() => this.toggleBuddy(u.id)}
                />
              </RnTouchableOpacity>
            )}
          />
        ) : (
          none
        )}
      </Layout>
    )
  }

  setName = (name: string) => {
    this.setState({
      name,
    })
  }
  toggleBuddy = (buddy: string) => {
    const { members } = this.state
    if (members.includes(buddy)) {
      this.setState({
        members: members.filter(id => id !== buddy),
      })
    } else {
      this.setState({
        members: [...members, buddy],
      })
    }
  }
  create = () => {
    const { members, name } = this.state
    // the button is off without a name (board chat-group-new-noname)
    if (!name.trim()) {
      return
    }
    ctx.uc
      .createChatGroup(name, members)
      .then(this.onCreateSuccess)
      .catch(this.onCreateFailure)
  }
  onCreateSuccess = (group: { id: string; name: string; jointed: boolean }) => {
    ctx.chat.upsertGroup(group)
    ctx.uc.joinChatGroup(group.id)
    ctx.nav.goToPageChatRecents()
  }
  onCreateFailure = (err: Error) => {
    ctx.chat.actionFailed(intlDebug`Couldn’t create the group`, err)
  }
}
