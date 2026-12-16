import { observer } from 'mobx-react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'

import { SectionTitle, UserItem } from '#/components/ContactUserItem'
import { Layout, LayoutFlatList } from '#/components/Layout'
import { RnText, RnTextInput, RnTouchableOpacity } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { themed } from '#/stores/themeStore'
import { actsBtn, actsHeight, actsPadBottom, actsTop } from '#/utils/actsPad'
import { fieldFocus } from '#/utils/fieldFocus'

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
      height: actsBtn,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
  }),
)

export const bottomBtnHeight = actsHeight(homeInset)
export const BottomBtn = observer((p: { label: string; onPress(): void }) => {
  const css = getCss()
  return (
    <View
      style={[
        css.Bottom,
        {
          paddingBottom: actsPadBottom(homeInset, RnKeyboard.isKeyboardShowing),
        },
      ]}
    >
      <RnTouchableOpacity onPress={p.onPress} style={css.Primary}>
        <RnText style={css.PrimaryText}>{p.label}</RnText>
      </RnTouchableOpacity>
    </View>
  )
})

@observer
export class PageChatGroupCreate extends Component {
  state: {
    name: string
    members: string[]
    typing: boolean
  } = {
    name: '',
    members: [],
    typing: false,
  }

  render() {
    const css = getCss()
    return (
      <Layout
        fabRender={() => (
          <BottomBtn label={intl`Create group`} onPress={this.create} />
        )}
        fabHeight={bottomBtnHeight}
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        onBack={ctx.nav.backToPageChatRecents}
        backLabel={intl`Contacts`}
        title={intl`New group chat`}
        noTopRule
      >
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
        <SectionTitle
          title={intl`Members`}
          count={intl`${this.state.members.length} chosen`}
        />
        <LayoutFlatList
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
    if (!name.trim()) {
      RnAlert.error({
        message: intlDebug`Group name is required`,
      })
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
    RnAlert.error({
      message: intlDebug`Failed to create the group chat`,
      err,
    })
  }
}
