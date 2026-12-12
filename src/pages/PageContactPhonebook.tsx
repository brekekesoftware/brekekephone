import { debounce, isEmpty, orderBy } from 'lodash'
import { observer } from 'mobx-react'
import { Component, Fragment } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  mdiAccountCircleOutline,
  mdiBriefcase,
  mdiCellphone,
  mdiHome,
  mdiMagnify,
  mdiPhone,
  mdiPlus,
} from '#/assets/icons'
import { SectionTitle, UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnText, RnTouchableOpacity } from '#/components/Rn'
import type { Phonebook } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnPicker } from '#/stores/RnPicker'
import { BackgroundTimer } from '#/utils/BackgroundTimer'

const css = StyleSheet.create({
  Loading: {
    marginTop: 20,
  },
})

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

  loadContactDetail = (id: string, cb: Function) => {
    ctx.pbx
      .getContact(id)
      .then(ct => {
        if (!ct) {
          return
        }
        const x = {
          ...ct,
          loaded: true,
        }
        ctx.contact.upsertPhonebook(x as Phonebook)
        cb(x)
      })
      .catch((err: Error) => {})
  }

  callRequest = (number: string, u: Phonebook) => {
    if (number !== '') {
      ctx.call.startCall(number.replace(/\s+/g, ''))
    } else {
      this.update(u.id)
      RnAlert.error({
        message: intlDebug`This contact doesn't have any phone number`,
      })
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
          key: 'workNumber',
          value: u.info.$tel_work,
          icon: mdiBriefcase,
        })
      }
      if (u.info.$tel_mobile) {
        numbers.push({
          key: 'cellNumber',
          value: u.info.$tel_mobile,
          icon: mdiCellphone,
        })
      }
      if (u.info.$tel_home) {
        numbers.push({
          key: 'homeNumber',
          value: u.info.$tel_home,
          icon: mdiHome,
        })
      }
      if (numbers.length === 1) {
        this.callRequest(numbers[0].value, u)
        return
      }
      RnPicker.open({
        options: numbers.map(i => ({
          key: i.value,
          label: i.value,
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

  onDelete = async () => {
    if (isEmpty(ctx.contact.selectedContactIds)) {
      return
    }
    try {
      const result = await ctx.pbx.deleteContact(
        Object.keys(ctx.contact.selectedContactIds),
      )
      if (result?.succeeded?.length) {
        ctx.contact.removeContacts(result.succeeded)
      }
      ctx.contact.selectedContactIds = {}
    } catch (err) {
      console.error(err)
    }
  }
  onCancel = () => {
    ctx.contact.isDeleteState = false
    ctx.contact.selectedContactIds = {}
  }
  render() {
    const phonebooks = orderBy(ctx.contact.phoneBooks, 'display_name')
    const groups = [
      { key: intl`Shared`, phonebooks: phonebooks.filter(u => u.shared) },
      { key: intl`Mine`, phonebooks: phonebooks.filter(u => !u.shared) },
    ].filter(gr => gr.phonebooks.length)
    const nDelete = Object.keys(ctx.contact.selectedContactIds).length
    // picking rows to delete: Cancel at the back place, Delete (n) at the top
    // right like Save on Edit buddy list (both were hidden in the ⋮)
    const del = ctx.contact.isDeleteState
    // New is the + beside search (design), not a second time here
    const options = [
      {
        label: intl`Delete contacts`,
        onPress: () => {
          ctx.contact.isDeleteState = true
        },
      },
      {
        label: intl`Reload`,
        onPress: ctx.contact.loadContacts,
      },
    ]

    return (
      <Layout
        dropdown={del ? undefined : options}
        onBack={del ? this.onCancel : undefined}
        backLabel={del ? intl`Cancel` : undefined}
        navRight={
          del
            ? {
                label: intl`Delete ` + `(${nDelete})`,
                onPress: this.onDelete,
                off: !nDelete,
              }
            : undefined
        }
        menu='contact'
        subMenu='phonebook'
        title={intl`Contacts`}
        search={{
          value: ctx.contact.phonebookSearchTerm,
          onValueChange: this.updateSearchText,
          placeholder: intl`Search name or number`,
          action: {
            icon: mdiPlus,
            label: intl`Create new contact`,
            onPress: ctx.nav.goToPagePhonebookCreate,
          },
        }}
      >
        {!phonebooks.length && !ctx.contact.loading && (
          <EmptyState
            {...(ctx.contact.phonebookSearchTerm
              ? {
                  icon: mdiMagnify,
                  title: intl`No results`,
                  help: intl`Try another name or number.`,
                }
              : {
                  icon: mdiAccountCircleOutline,
                  title: intl`No phonebook entries yet`,
                  help: intl`Add one with the + button.`,
                })}
          />
        )}
        <View>
          {groups.map(gr => (
            <Fragment key={gr.key}>
              <SectionTitle title={gr.key} />
              {gr.phonebooks.map((u, i) =>
                ctx.contact.isDeleteState ? (
                  <RnTouchableOpacity
                    onPress={() => ctx.contact.selectContactId(u.id)}
                    disabled={u.shared}
                  >
                    <UserItem
                      key={i}
                      name={u?.display_name || intl`<Unnamed>`}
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
                    key={i}
                    phonebook={`${u.phonebook}${u.shared ? 'Ⓢ' : ''}`}
                    name={`${u?.display_name || intl`<Unnamed>`}`}
                    phonebookInfo={u}
                    canTouch
                  />
                ),
              )}
            </Fragment>
          ))}
        </View>
        {ctx.contact.loading ? (
          <RnText
            style={css.Loading}
            warning
            small
            normal
            center
          >{intl`Loading...`}</RnText>
        ) : ctx.contact.hasLoadmore ? (
          <RnTouchableOpacity onPress={ctx.contact.loadMoreContacts}>
            <RnText
              style={css.Loading}
              primary
              small
              normal
              center
            >{intl`Load more contacts`}</RnText>
          </RnTouchableOpacity>
        ) : null}
      </Layout>
    )
  }
}
