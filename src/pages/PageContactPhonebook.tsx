import { debounce, orderBy } from 'lodash'
import { observer } from 'mobx-react'
import { Component, Fragment } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  mdiAccount,
  mdiAlertCircleOutline,
  mdiBriefcase,
  mdiCellphone,
  mdiCloudOffOutline,
  mdiHome,
  mdiMagnify,
  mdiPhone,
  mdiPlus,
  mdiRefresh,
} from '#/assets/icons'
import { SectionTitle, UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import { RnIcon } from '#/components/RnIcon'
import { ActivityIndicator } from '#/components/Spinner'
import type { Phonebook } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { isPbxDown } from '#/utils/colleaguesView'
import { pbName } from '#/utils/pbName'

const mdiTrashCanOutline =
  'M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M7,6H17V19H7V6M9,8V17H11V8H9M13,8V17H15V8H13Z'

// design .loadmore / .wait: Load more in the action colour, loading is quiet grey with a spinner
const getCss = themed(t =>
  StyleSheet.create({
    More: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 44,
      paddingTop: 8,
      paddingBottom: 16,
    },
    MoreText: { color: t.action, fontSize: 16, fontWeight: '600' },
    Wait: { color: t.text2, fontSize: 14, lineHeight: 20 },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 16, width: 16 },
    // design delete mode: the small help line under the title, then the rule
    Help: {
      paddingHorizontal: 16,
      paddingBottom: 8,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      borderBottomWidth: 1,
      borderBottomColor: t.line,
    },
  }),
)

@observer
export class PageContactPhonebook extends Component {
  componentDidMount() {
    ctx.contact.getManageItems()
    const id = BackgroundTimer.setInterval(() => {
      if (!ctx.pbx.client) {
        return
      }
      ctx.contact.loadContactsFirstTime()
      BackgroundTimer.clearInterval(id)
    }, 1000)
  }
  componentWillUnmount = () => {
    if (ctx.contact.isDeleteState) {
      ctx.contact.isDeleteState = false
      ctx.contact.selectedContactIds = {}
    }
  }
  update = (id: string) => {
    const contact = ctx.contact.getPhonebookById(id)
    if (contact?.loaded) {
      ctx.nav.goToPagePhonebookUpdate({
        contact,
      })
    } else {
      this.loadContactDetail(id, (ct: Phonebook) => {
        ctx.nav.goToPagePhonebookUpdate({
          contact: ct,
        })
      })
    }
  }

  // board contacts-pb-open-failed: while the entry reads its call button spins; a failed
  // read says so with a toast and the row stays (before: nothing happened)
  loadContactDetail = async (id: string, cb: Function) => {
    if (ctx.contact.pbOpeningId) {
      return
    }
    ctx.contact.pbOpeningId = id
    const x = await ctx.contact.readPhonebook(id)
    ctx.contact.pbOpeningId = ''
    if (!x) {
      const u = ctx.contact.getPhonebookById(id)
      const name = pbName(u?.display_name, u?.info) || intl`No name`
      ctx.toast.warning(
        intl`Couldn’t open ${name}. Check the connection, then try again.`,
        4000,
        true,
      )
      return
    }
    cb(x)
  }

  callRequest = (number: string, u: Phonebook) => {
    if (number !== '') {
      ctx.call.startCall(number.replace(/\s+/g, ''))
    } else {
      // board contacts-pb-no-number: no number = open the entry to add one, no error
      this.update(u.id)
    }
  }

  onIcon0 = (u0: Phonebook) => {
    if (!u0) {
      return
    }

    const onIcon0 = (u: Phonebook) => {
      if (!u) {
        return
      }
      if (!u.info.$tel_work && !u.info.$tel_home && !u.info.$tel_mobile) {
        this.callRequest('', u)
        return
      }
      const numbers: {
        key: string
        value: string
        icon: string
      }[] = []
      if (u.info.$tel_work) {
        numbers.push({
          key: intl`Work`,
          value: u.info.$tel_work,
          icon: mdiBriefcase,
        })
      }
      if (u.info.$tel_mobile) {
        numbers.push({
          key: intl`Mobile`,
          value: u.info.$tel_mobile,
          icon: mdiCellphone,
        })
      }
      if (u.info.$tel_home) {
        numbers.push({
          key: intl`Home`,
          value: u.info.$tel_home,
          icon: mdiHome,
        })
      }
      if (numbers.length === 1) {
        this.callRequest(numbers[0].value, u)
        return
      }
      RnPicker.open({
        title: u.display_name,
        // design contacts-pb-pick: nothing is picked until a number is tapped
        cancelLabel: intl`Cancel`,
        options: numbers.map(i => ({
          key: i.value,
          label: i.key,
          // the number small and grey on the right
          aside: i.value,
          icon: i.icon,
        })),
        onSelect: (e: string) => this.callRequest(e, u),
      })
    }
    if (u0.loaded) {
      onIcon0(u0)
      return
    }
    this.loadContactDetail(u0.id, () => {
      onIcon0(u0)
    })
  }

  updateSearchText = (v: string) => {
    ctx.contact.phonebookSearchTerm = v
    this.loadContactsDebounced()
    ctx.contact.selectedContactIds = {}
  }
  loadContactsDebounced = debounce(() => {
    ctx.contact.offset = 0
    ctx.contact.loadContacts()
  }, 500)

  askDelete = () => {
    const n = Object.keys(ctx.contact.selectedContactIds).length
    if (!n) {
      return
    }
    RnAlert.prompt({
      title: n === 1 ? intl`Delete 1 entry?` : intl`Delete ${n} entries?`,
      message: intl`They are removed from the PBX phonebook. This can’t be undone.`,
      confirmText: intl`Delete`,
      danger: true,
      onConfirm: this.onDelete,
    })
  }
  onDelete = async () => {
    const ids = Object.keys(ctx.contact.selectedContactIds)
    if (!ids.length) {
      return
    }
    let done: string[] = []
    // with the PBX link down the PAL call never answers (iPhone 12-20: no toast
    // after 50 s): fail at once, like Save on the entry page
    if (ctx.pbx.client && ctx.auth.pbxState === 'success') {
      try {
        const result = await ctx.pbx.deleteContact(ids)
        done = (result?.succeeded || []).map(String)
        if (done.length) {
          ctx.contact.removeContacts(done)
        }
      } catch (err) {
        console.error('phonebook entries not deleted:', err)
      }
    }
    // board contacts-pb-delete-failed: delete mode stays, the entries not deleted stay
    // ticked for Delete again, a toast says how many and what to do
    const left = ids.filter(id => !done.includes(id))
    ctx.contact.selectedContactIds = Object.fromEntries(
      left.map(id => [id, true]),
    )
    if (left.length) {
      ctx.toast.error(
        {
          message:
            left.length === 1
              ? intlDebug`Couldn’t delete 1 entry. Check the connection and tap Delete again.`
              : intlDebug`Couldn’t delete ${left.length} entries. Check the connection and tap Delete again.`,
        },
        5000,
        true,
      )
    }
  }
  // Try again (board contacts-pb-load-failed): with the PBX down reconnect now (the
  // Phonebook loads when it is up), else load the first page again
  reload = () => {
    if (ctx.auth.pbxState !== 'success') {
      ctx.auth.retryNow()
      return
    }
    ctx.contact.refreshContacts()
  }
  // the same page / search again (the offset stays where Load more put it)
  retryMore = () => {
    if (ctx.auth.pbxState !== 'success') {
      ctx.auth.retryNow()
      return
    }
    ctx.contact.loadContacts()
  }
  onCancel = () => {
    ctx.contact.isDeleteState = false
    ctx.contact.selectedContactIds = {}
  }
  render() {
    const css = getCss()
    const phonebooks = orderBy(ctx.contact.phoneBooks, 'display_name')
    const nDelete = Object.keys(ctx.contact.selectedContactIds).length
    // picking rows to delete: Cancel at the back place, Delete (n) at the top
    // right like Save on Edit buddy list (both were hidden in the ⋮)
    const del = ctx.contact.isDeleteState
    const shared = {
      key: intl`Shared`,
      phonebooks: phonebooks.filter(u => u.shared),
    }
    const mine = {
      key: intl`Mine`,
      phonebooks: phonebooks.filter(u => !u.shared),
    }
    // deleting: your own entries first, the locked shared ones under them
    const groups = (del ? [mine, shared] : [shared, mine]).filter(
      gr => gr.phonebooks.length,
    )
    // board contacts-pb-load-failed: the entries are still on the PBX, only not loaded
    const failed =
      ctx.contact.phonebookFailed ||
      isPbxDown(ctx.auth.pbxState, ctx.auth.pbxTotalFailure)
    // board contacts-pb-more-failed: entries on screen and a load did not go through: they
    // stay with a quiet line under them; a failed new search hides the old rows
    const moreFailed = failed && !!phonebooks.length && !ctx.contact.loading
    const staleRows =
      moreFailed &&
      ctx.contact.phonebookListQ !== ctx.contact.phonebookSearchTerm

    return (
      <Layout
        // New is the + beside search (design); the ⋮ opens the menu sheet
        dropdown={
          del
            ? undefined
            : [
                {
                  icon: mdiRefresh,
                  label: intl`Reload`,
                  onPress: () => ctx.contact.loadContacts(),
                },
                {
                  icon: mdiTrashCanOutline,
                  label: intl`Delete entries`,
                  danger: true,
                  redSmall: true,
                  onPress: () => {
                    ctx.contact.isDeleteState = true
                  },
                },
              ]
        }
        onBack={del ? this.onCancel : undefined}
        backLabel={del ? intl`Cancel` : undefined}
        backPlain={del}
        // the help line under the title carries the rule (design contacts-pb-delete)
        noTopRule={del && !!shared.phonebooks.length}
        navRight={
          del
            ? {
                label: intl`Delete (${nDelete})`,
                onPress: this.askDelete,
                // red like the board's act 'danger'; grey while nothing is ticked
                danger: true,
                off: !nDelete,
              }
            : undefined
        }
        menu='contact'
        subMenu='phonebook'
        segment={del ? [] : undefined}
        title={del ? intl`Delete entries` : intl`Contacts`}
        dropdownTitle={intl`Phonebook`}
        search={
          del
            ? undefined
            : {
                value: ctx.contact.phonebookSearchTerm,
                onValueChange: this.updateSearchText,
                placeholder: intl`Search name or number`,
                action: {
                  icon: mdiPlus,
                  label: intl`Create new contact`,
                  onPress: ctx.nav.goToPagePhonebookCreate,
                },
              }
        }
      >
        {del && !!shared.phonebooks.length && (
          <RnText style={css.Help}>
            {intl`Shared entries can’t be deleted here.`}
          </RnText>
        )}
        {!phonebooks.length && !ctx.contact.loading && (
          <EmptyState
            {...(failed
              ? {
                  icon: mdiCloudOffOutline,
                  title: intl`Phonebook could not load`,
                  help: intl`Check the connection, then try again.`,
                  action: {
                    label: intl`Try again`,
                    onPress: this.reload,
                    primary: true,
                  },
                }
              : ctx.contact.phonebookSearchTerm
                ? {
                    icon: mdiMagnify,
                    title: intl`No results`,
                    help: intl`Try another name or number.`,
                  }
                : {
                    icon: mdiAccount,
                    title: intl`No phonebook entries yet`,
                    help: intl`Add one with the + button.`,
                  })}
          />
        )}
        <View>
          {!staleRows &&
            groups.map(gr => (
              <Fragment key={gr.key}>
                <SectionTitle
                  title={gr.key}
                  // design contacts-pb-delete-ask: 'Mine 2 chosen'
                  count={
                    del && gr.key === mine.key && nDelete
                      ? intl`${nDelete} chosen`
                      : undefined
                  }
                />
                {gr.phonebooks.map((u, i) =>
                  ctx.contact.isDeleteState ? (
                    <RnTouchableOpacity
                      onPress={() => ctx.contact.selectContactId(u.id)}
                      disabled={u.shared}
                    >
                      <UserItem
                        key={i}
                        name={pbName(u?.display_name, u?.info) || intl`No name`}
                        noName={!pbName(u?.display_name, u?.info)}
                        subText={
                          u.info?.$tel_work ||
                          u.info?.$tel_mobile ||
                          u.info?.$tel_home ||
                          (u.loaded ? intl`No number` : '')
                        }
                        isSelection
                        isSelected={ctx.contact.selectedContactIds[u.id]}
                        disabled={u.shared}
                        onSelect={() => ctx.contact.selectContactId(u.id)}
                      />
                    </RnTouchableOpacity>
                  ) : (
                    <UserItem
                      isContact
                      onPress={() => this.update(u.id)}
                      iconFuncs={[() => this.onIcon0(u)]}
                      icons={[mdiPhone]}
                      loadings={ctx.contact.pbOpeningId === u.id || undefined}
                      key={i}
                      phonebook={`${u.phonebook}${u.shared ? 'Ⓢ' : ''}`}
                      name={pbName(u?.display_name, u?.info) || intl`No name`}
                      noName={!pbName(u?.display_name, u?.info)}
                      phonebookInfo={u}
                      canTouch
                    />
                  ),
                )}
              </Fragment>
            ))}
        </View>
        {moreFailed ? (
          <View style={css.More}>
            {/* board contacts-pb-more-failed: orange alert icon before the quiet line */}
            <RnIcon
              path={mdiAlertCircleOutline}
              color={ctx.theme.t.warn}
              size={16}
              style={css.Icon}
            />
            <RnText
              style={css.Wait}
            >{intl`Couldn’t load more entries.`}</RnText>
            <RnTouchableOpacity onPress={this.retryMore}>
              <RnText style={css.MoreText}>{intl`Try again`}</RnText>
            </RnTouchableOpacity>
          </View>
        ) : ctx.contact.loading ? (
          <View style={css.More}>
            <ActivityIndicator size='small' color={css.MoreText.color} />
            <RnText style={css.Wait}>{intl`Loading…`}</RnText>
          </View>
        ) : ctx.contact.hasLoadmore ? (
          <RnTouchableOpacity
            onPress={ctx.contact.loadMoreContacts}
            style={css.More}
          >
            <RnText style={css.MoreText}>{intl`Load more entries`}</RnText>
          </RnTouchableOpacity>
        ) : null}
      </Layout>
    )
  }
}
