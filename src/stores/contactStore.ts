import { debounce, isEqual, uniqBy } from 'lodash'
import { action, computed, observable } from 'mobx'

import type { ItemPhonebook, PbxBook } from '#/brekekejs'
import { ctx } from '#/stores/ctx'
import { intlDebug } from '#/stores/intl'
import { arrToMap } from '#/utils/arrToMap'
import { keepPbNumbers } from '#/utils/keepPbNumbers'
import { pbCaption } from '#/utils/pbFieldOrder'

export type PbxUser = {
  id: string
  name: string
  talkers?: {
    id: string
    status: string // 'calling' | 'ringing' | 'talking' | 'holding'
    role?: string // c = caller, s = callee
    other?: string // the other party's number
  }[]
}
export type UcUser = {
  id: string
  name: string
  avatar: string
  status: string // 'online' | 'offline' | 'idle' | 'busy'
  statusText: string
}
// export type PBContact = {
//   aid: string
//   display_name: string
//   phonebook: string
//   shared: boolean
//   loaded?: boolean
//   hidden: boolean
//   info: Phonebook
// }
export type ContactInfo = { [k: string]: string }
export type Phonebook = {
  id: string
  display_name: string
  phonebook: string
  shared: boolean
  loaded?: boolean
  // if user is empty, it is shared
  // if user is specified, it means it is belonged to that user
  user?: string
  info: ContactInfo
}
export type ItemPBForm = ItemPhonebook & {
  name: string
  disabled?: boolean
  value?: string
  onValueChange?: Function
  rule?: string
  hidden?: boolean | undefined
  label: string
  isFocus?: boolean
  maxLength: number
}

export type PickerItemOption = {
  onSelect: Function
  listOption: ItemPBForm[]
  // board contacts-pb-field-exists: the label of a field already on the entry, else undefined
  onForm?: (typed: string) => string | undefined
}

export class ContactStore {
  @observable accessor usersSearchTerm = ''
  @observable accessor phonebookSearchTerm = ''
  @observable accessor chatSearchTerm = ''
  @observable accessor callSearchRecents = ''
  @observable accessor loading = false
  @observable accessor hasLoadmore = false
  @observable accessor offset = 0
  numberOfContactsPerPage = 20
  // the Phonebook did not come (load failed or PBX down): the page says so with Try again,
  // not 'No phonebook entries yet' (board contacts-pb-load-failed)
  @observable accessor phonebookFailed = false
  // board contacts-pb-more-failed: the search the rows on screen came for; a failed new
  // search must not show the old rows as its results
  @observable accessor phonebookListQ = ''
  // board contacts-pb-row-wait: a row whose number read failed says so (not 'no number')
  @observable accessor pbNumberFailed: { [id: string]: boolean } = {}
  // board contacts-pb-open-failed: the entry being read after a tap (its call button spins)
  @observable accessor pbOpeningId = ''

  // read one entry's details; undefined when the read failed
  readPhonebook = async (id: string): Promise<Phonebook | undefined> => {
    const ct = await ctx.pbx.getContact(id).catch(() => undefined)
    if (!ct) {
      this.pbNumberFailed = { ...this.pbNumberFailed, [id]: true }
      return
    }
    if (this.pbNumberFailed[id]) {
      const { [id]: _, ...rest } = this.pbNumberFailed
      this.pbNumberFailed = rest
    }
    const x = { ...ct, loaded: true } as Phonebook
    this.upsertPhonebook(x)
    return x
  }

  loadContacts = async () => {
    await ctx.auth.waitPbx()
    if (this.loading) {
      return
    }
    if (ctx.auth.pbxState !== 'success') {
      this.phonebookFailed = true
      return
    }
    this.loading = true
    this.phonebookFailed = false
    await ctx.pbx
      .getContacts({
        search_text: this.phonebookSearchTerm,
        offset: this.offset,
        limit: this.numberOfContactsPerPage,
      })
      .then(arr => {
        if (!arr) {
          this.phonebookFailed = true
          return
        }
        this.setPhonebook(arr as Phonebook[])
        this.phonebookListQ = this.phonebookSearchTerm
        this.hasLoadmore = arr.length === this.numberOfContactsPerPage
        void this.loadNumbers(arr.map(c => c.id))
      })
      .catch(err => {
        console.error('loadContacts error:', err)
        this.phonebookFailed = true
      })
    this.loading = false
  }

  // the list call has no numbers; each row shows its first number like the design,
  // so read each new contact once, a few at a time (at most one page of 20)
  private loadNumbers = async (ids: string[]) => {
    const todo = ids.filter(id => {
      const p = this.getPhonebookById(id)
      return p && !p.loaded
    })
    const one = async (): Promise<void> => {
      const id = todo.shift()
      if (!id) {
        return
      }
      await this.readPhonebook(id)
      return one()
    }
    await Promise.all([one(), one(), one(), one()])
  }

  @observable accessor alreadyLoadContactsFirstTime = false
  @action loadContactsFirstTime = () => {
    if (this.alreadyLoadContactsFirstTime) {
      return
    }
    this.loadContacts().then(() => {
      this.alreadyLoadContactsFirstTime = true
    })
  }
  @action loadMoreContacts = () => {
    // a tap while a page loads or the PBX is down moved the offset with no load: 20 contacts were skipped
    if (this.loading || ctx.auth.pbxState !== 'success') {
      return
    }
    this.offset += this.numberOfContactsPerPage
    this.loadContacts()
  }
  @action refreshContacts = () => {
    this.offset = 0
    this.loadContacts()
  }
  // delete function
  @observable accessor selectedContactIds: { [id: string]: boolean } = {}
  @observable accessor isDeleteState: boolean = false

  @action selectContactId = (userId: string) => {
    if (this.selectedContactIds[userId]) {
      delete this.selectedContactIds[userId]
    } else {
      this.selectedContactIds[userId] = true
    }
  }
  @action removeContacts = (ids: string[] | number[]) => {
    ids.forEach(id => {
      delete this.phoneBooksMap[id.toString()]
    })
    this.phoneBooks = Object.values(this.phoneBooksMap)
    ids.forEach(id => this.fullPhonebooks.delete(id.toString()))
  }

  // create/update contact
  @observable accessor showPickerItem: PickerItemOption | null = null

  @action openPicker = (picker: PickerItemOption) => {
    this.showPickerItem = picker
  }

  @action dismissPicker = () => {
    this.showPickerItem = null
  }
  getManagerContact = (lang?: string) =>
    window.Brekeke.Phonebook.getManager(lang ? lang : ctx.intl.locale)
  getItemPhonebook = (lang?: string) =>
    window.Brekeke.Phonebook.getManager(lang ? lang : ctx.intl.locale)?.item

  getManageItems = (lang?: string) => {
    const items = window.Brekeke.Phonebook.getManager(
      lang ? lang : ctx.intl.locale,
    )?.item
    if (!items || !items.length) {
      return []
    }
    const newItems = items.map(i => ({
      ...i,
      name: i.id,
      disabled: undefined,
      label: i.id.startsWith('$') ? pbCaption(i.caption ?? '') : i.id,
      keyboardType: i.type === 'phone' ? 'numeric' : 'default',
      maxLength: 50,
    })) as any as ItemPBForm[]
    return newItems
  }

  // pbxUsers
  @observable accessor pbxUsers: PbxUser[] = []
  // the Colleagues list (pbx users or buddy list) arrived once since sign in:
  // until then Colleagues shows Loading…, board contacts-loading
  @observable accessor colleaguesLoaded = false
  // the Colleagues list did not come: 'Colleagues could not load' + Try again,
  // not 'No contacts yet' (board contacts-load-failed)
  @observable accessor colleaguesFailed = false

  getPbxUsers = async () => {
    try {
      const ca = ctx.auth.getCurrentAccount()
      if (!ca) {
        return
      }
      this.colleaguesFailed = false
      const res = await ctx.pbx.getUsers(ca.pbxTenant)
      if (!res) {
        this.colleaguesFailed = true
        return
      }
      // a reload keeps the stored talker states
      const old = arrToMap(this.pbxUsers, 'id', (u: PbxUser) => u) as {
        [id: string]: PbxUser
      }
      this.pbxUsers = res
        .filter(u => u[0] !== ca.pbxUsername)
        .map(id => ({ id: id[0], name: id[1], talkers: old[id[0]]?.talkers }))
    } catch (err) {
      console.error(err)
      this.colleaguesFailed = true
    } finally {
      this.colleaguesLoaded = true
    }
  }
  // Try again (board contacts-load-failed): with the PBX down reconnect now (the lists
  // load when it is up, api/index.ts onPBXConnectionStarted), else the same load as there
  reloadColleagues = () => {
    if (ctx.auth.pbxState !== 'success') {
      ctx.auth.retryNow()
      return
    }
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }
    // board contacts-loading: wait with Loading… until the reload ends, not 'No contacts yet'
    this.colleaguesLoaded = false
    this.colleaguesFailed = false
    if (ctx.auth.isBigMode() || !ca.pbxLocalAllUsers) {
      if (ca.ucEnabled) {
        void ctx.user.loadUcBuddyList()
      } else {
        void ctx.user.loadPbxBuddyList()
      }
    } else {
      void this.getPbxUsers()
    }
  }
  // boards contacts-pb-save-failed / contacts-pb-delete-failed: the page stays as it was,
  // a toast says what was not done and what to do (the same toast as the buddy list)
  pbSaveFailed = (err: unknown) => {
    console.error('phonebook entry not saved:', err)
    ctx.toast.error(
      {
        message: intlDebug`Couldn’t save the entry. Check the connection and tap Save again.`,
      },
      5000,
      true,
    )
  }
  setTalkerStatus = (
    userId: string,
    talkerId: string,
    status: string,
    ev?: { role?: string; other?: string },
  ) => {
    const u = this.getPbxUserById(userId)
    if (!u) {
      return
    }
    if (!u.talkers) {
      u.talkers = []
    }
    if (!status) {
      u.talkers = u.talkers.filter(t => t.id !== talkerId)
    } else {
      const talker = u.talkers.find(t => t.id === talkerId)
      if (!talker) {
        u.talkers.push({
          id: talkerId,
          status,
          role: ev?.role,
          other: ev?.other,
        })
      } else {
        talker.status = status
        if (ev?.other) {
          talker.other = ev.other
          talker.role = ev.role
        }
      }
    }
    this.pbxUsers = [...this.pbxUsers]
    // a pickup offer shows the caller's name: look the number up once (cached),
    // only for the pickup group, never for every colleague's call
    const other = ev?.other
    if (
      status === 'ringing' &&
      other &&
      this.pickupMembers.includes(userId) &&
      !this.pbxUsersMap[other]
    ) {
      void this.updateContact(other)
    }
  }
  // a call which ended while the PBX was away sends no event any more
  @action clearTalkers = () => {
    this.pbxUsers.forEach(u => {
      u.talkers = undefined
    })
    this.pbxUsers = [...this.pbxUsers]
    Object.values(this.extraPbxUsersMap).forEach(u => {
      u.talkers = undefined
    })
  }
  @computed private get pbxUsersMap() {
    return arrToMap(this.pbxUsers, 'id', (u: PbxUser) => u) as {
      [k: string]: PbxUser
    }
  }
  @observable private accessor extraPbxUsersMap: { [k: string]: PbxUser } = {}
  getPbxUserById = (id: string) => {
    const u = this.pbxUsersMap[id] || this.extraPbxUsersMap[id]
    // a phonebook row has no extension: asking the server for extension null gave
    //   'Unknown Error.' and an 'Internet connection failed' toast
    if (!u && id && !this.extraPbxUsersLoadingMap[id]) {
      this.extraPbxUsersLoadingMap[id] = true
      this.extraPbxUsersBatch.push(id)
      this.getExtraPbxUsersBatch()
    }
    return u
  }

  private extraPbxUsersLoadingMap: { [k: string]: boolean } = {}
  private extraPbxUsersBatch: string[] = []
  private getExtraPbxUsersBatch = debounce(() => {
    const ids = this.extraPbxUsersBatch
    this.extraPbxUsersBatch = []
    ctx.pbx
      .getExtraUsers(ids)
      .then(
        action(arr => {
          arr?.forEach(u => {
            this.extraPbxUsersMap[u.id] = u
          })
        }),
      )
      .catch(() => {
        // mimic finally
      })
      .then(
        action(() =>
          ids.forEach(id => {
            delete this.extraPbxUsersLoadingMap[id]
          }),
        ),
      )
  }, 17)

  @observable accessor ucUsers: UcUser[] = []
  @action updateUcUsers = (users: UcUser[]) => {
    const usersMap = this.ucUsersMap
    let changed = false
    users.forEach(u => {
      const u0 = usersMap[u.id]
      if (!u0 || isEqual(u0, u)) {
        return
      }
      Object.assign(u0, u)
      changed = true
    })
    if (changed) {
      this.ucUsers = [...this.ucUsers]
    }
  }
  @computed private get ucUsersMap() {
    return arrToMap(this.ucUsers, 'id', (u: UcUser) => u) as {
      [k: string]: UcUser
    }
  }
  getUcUserById = (id: string) => this.ucUsersMap[id]

  @observable accessor phoneBooks: Phonebook[] = []
  @observable accessor pbxBooks: PbxBook[] = []

  // an answer older than the applied one is dropped; newer ones show while the user types
  private pbxBooksSeq = 0
  private pbxBooksApplied = 0
  // keeps the shown list until the new answer, so it does not blink while typing
  @action loadPbxBoook = () => {
    const seq = ++this.pbxBooksSeq
    ctx.pbx
      .getPhonebooks()
      .catch((err: Error) => {
        console.error('getPhonebooks:', err)
        return undefined
      })
      .then(res => {
        if (seq > this.pbxBooksApplied) {
          this.pbxBooksApplied = seq
          this.pbxBooks = res || []
        }
      })
  }
  @action clearPbxBooks = () => {
    this.pbxBooksApplied = this.pbxBooksSeq
    this.pbxBooks = []
  }
  // only a looked up contact has its numbers: a list reload replaces its row
  private fullPhonebooks = new Map<string, Phonebook>()
  @action upsertPhonebook = (p: Phonebook) => {
    if (p.info) {
      this.fullPhonebooks.set(p.id, { ...this.fullPhonebooks.get(p.id), ...p })
    }
    const p0 = this.getPhonebookById(p.id)
    if (!p0) {
      this.phoneBooks.push(p)
    } else {
      Object.assign(p0, p)
    }

    // update display name for recent call
    const partyNumber =
      p.info?.$tel_mobile || p.info?.$tel_work || p.info?.$tel_home
    if (partyNumber) {
      ctx.auth.updatePartyNameRecentCall({
        partyName: p.display_name,
        partyNumber,
      })
    }

    this.phoneBooks = [...this.phoneBooks]
  }
  @action setPhonebook = (p: Phonebook | Phonebook[]) => {
    if (!p) {
      return
    }
    if (!Array.isArray(p)) {
      p = [p]
    }
    if (this.offset > 0) {
      this.phoneBooks = uniqBy([...this.phoneBooks, ...p], 'id')
    } else {
      this.phoneBooks = uniqBy(keepPbNumbers(this.phoneBooks, p), 'id')
    }
  }
  @computed private get phoneBooksMap() {
    return arrToMap(this.phoneBooks, 'id', (u: Phonebook) => u) as {
      [k: string]: Phonebook
    }
  }

  updateContact = async (partyNumber: string) => {
    if (!partyNumber) {
      return
    }
    const c = this.getPhoneBookByPhoneNumber(partyNumber)
    if (c) {
      return
    }
    // try to get contact info from pbx
    if (this.updateContactCache[partyNumber]) {
      return
    }
    this.updateContactCache[partyNumber] = this.updateContactWithoutCache(
      partyNumber,
    ).catch(() => {
      delete this.updateContactCache[partyNumber]
    })
  }
  private updateContactCache: { [k: string]: Promise<void> | undefined } = {}
  private updateContactWithoutCache = async (partyNumber: string) => {
    const cache = this.updateContactCache
    const contacts = await ctx.pbx.getContacts({
      search_text: partyNumber,
      offset: 0,
      limit: 1,
    })
    // undefined: no PBX client, ask again next time
    if (!contacts) {
      delete this.updateContactCache[partyNumber]
      return
    }
    if (!contacts.length) {
      return
    }
    const contact = await ctx.pbx.getContact(contacts[0].id)
    if (!contact) {
      delete this.updateContactCache[partyNumber]
      return
    }
    // clearStore ran meanwhile: this contact is of the account before
    if (cache !== this.updateContactCache) {
      return
    }
    ctx.contact.upsertPhonebook(contact as Phonebook)
  }

  getPhoneBookByPhoneNumber = (phoneNumber?: string) => {
    if (!phoneNumber) {
      return
    }
    const has = (p: Phonebook) =>
      p.info.$tel_mobile === phoneNumber ||
      p.info.$tel_home === phoneNumber ||
      p.info.$tel_work === phoneNumber
    const found = this.phoneBooks.find(has)
    if (found) {
      return found
    }
    const full = Array.from(this.fullPhonebooks.values()).find(has)
    return full && { ...full, ...this.phoneBooksMap[full.id], info: full.info }
  }
  getParkNameByParkNumber = (parkNumber?: string) => {
    if (!parkNumber) {
      return
    }
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }
    const arr =
      ca.parks?.map((p, i) => ({
        park: p,
        name: ca.parkNames?.[i] || '',
      })) || []
    const parks = uniqBy(arr, 'park')
    return parks.find(p => p.park === parkNumber)?.name
  }
  getPhonebookById = (id: string) => this.phoneBooksMap[id]

  // call pickup: the members of this user's pickup group (empty = no group, no offer)
  @observable accessor pickupMembers: string[] = []
  loadPickupGroup = async () => {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }
    try {
      this.pickupMembers = await ctx.pbx.getPickupGroupMembers(
        ca.pbxTenant,
        ca.pbxUsername,
      )
    } catch (err) {
      // no retry: without the group the app only shows no pickup offer
      console.error('loadPickupGroup', err)
      this.pickupMembers = []
    }
  }
  // a colleague in the pickup group whose phone rings now (not their own outgoing call)
  @computed get pickupRinging() {
    const me = ctx.auth.getCurrentAccount()?.pbxUsername
    for (const id of this.pickupMembers) {
      const u = this.pbxUsersMap[id] || this.extraPbxUsersMap[id]
      // not their own outgoing call, and not a call from this user
      const t = u?.talkers?.find(
        _ => _.status === 'ringing' && _.role !== 'c' && _.other !== me,
      )
      if (u && t) {
        return { user: u, talker: t }
      }
    }
    return undefined
  }

  clearStore = () => {
    this.phoneBooks = []
    this.fullPhonebooks.clear()
    this.ucUsers = []
    this.pbxUsers = []
    this.colleaguesLoaded = false
    this.colleaguesFailed = false
    this.phonebookFailed = false
    this.pickupMembers = []
    this.loading = false
    this.hasLoadmore = false
    this.showPickerItem = null
    this.clearPbxBooks()
    this.alreadyLoadContactsFirstTime = false
    this.selectedContactIds = {}
    this.updateContactCache = {}
  }
}

ctx.contact = new ContactStore()

// prioritize displaying phonebook name first for calls
export const getPbxName = (o: {
  partyNumber?: string
  preferPbxName?: boolean
}) => {
  if (!o.partyNumber) {
    return undefined
  }

  const phonebookName = ctx.contact.getPhoneBookByPhoneNumber(
    o.partyNumber,
  )?.display_name
  const pbxUserName = ctx.contact.getPbxUserById(o.partyNumber)?.name
  const parkName = ctx.contact.getParkNameByParkNumber(o.partyNumber)

  return o.preferPbxName
    ? pbxUserName || phonebookName || parkName
    : phonebookName || pbxUserName || parkName
}

export const getPbxNameWithUpdateContact = async (partyNumber: string) => {
  await ctx.contact.updateContact(partyNumber)
  return getPbxName({ partyNumber })
}

export const getPhoneappliName = async (partyNumber: string) => {
  const ca = ctx.auth.getCurrentAccount()
  if (!ca) {
    return
  }

  const { pbxTenant, pbxUsername } = ca
  try {
    const rs = await ctx.pbx.getPhoneappliContact(
      pbxTenant,
      pbxUsername,
      partyNumber,
    )
    return rs?.display_name
  } catch (err) {
    console.error(err)
    return
  }
}
