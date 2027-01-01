import { cloneDeep, isEqual } from 'lodash'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiAlert, mdiLock, mdiPlus } from '#/assets/icons'
import { SignInBrokeBanner } from '#/components/ConnectionBanner'
import { EdgeSwipeBack } from '#/components/EdgeSwipeBack'
import { Layout } from '#/components/Layout'
import {
  LocalNetworkBanner,
  LocalNetworkOk,
  useLocalNetwork,
} from '#/components/LocalNetworkBanner'
import {
  RnIcon,
  RnText,
  RnTextInput,
  RnTouchableOpacity,
} from '#/components/Rn'
import {
  SettingsRow,
  SettingsSection,
  SettingsSwitchRow,
} from '#/components/SettingsRow'
import { ActivityIndicator } from '#/components/Spinner'
import { isAndroid, isIos, isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { toPhoneIndex } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { addBackCloser, addPageBack } from '#/utils/backCloser'
import { getConnectionStatus } from '#/utils/getConnectionStatus'
import type { RingtoneOption } from '#/utils/getRingtoneOptions'
import { getRingtoneOptions } from '#/utils/getRingtoneOptions'
import { inputDrop } from '#/utils/inputDrop'
import {
  accountToSave,
  linkPasswordMask,
  withLinkMask,
} from '#/utils/linkAuth'
import PreviewRingtone from '#/utils/PreviewRingtone'
import {
  handleUploadRingtone,
  saveRingtoneSelection,
  validateRingtone,
} from '#/utils/ringtonePicker'
import { isStacked } from '#/utils/largeFont'
import { useForm } from '#/utils/useForm'
import { useStore } from '#/utils/useStore'

const getCss = themed(t =>
  StyleSheet.create({
    RefusedGap: { marginTop: -20 },
    UpdateGap: { marginTop: -8 },
    // the banner's 12 and the field's 12 stand as one 12 px gap on the board
    BrokeGap: { marginTop: -12 },
    Help: {
      paddingHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    LockedHelp: { marginTop: 8 },
    LockedTop: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      // design .top: 0.5rem under the help line, then the rule
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderColor: t.line,
    },
    // RnIcon has flex: 1; without a fixed size it takes half the row on iOS
    LockedTopIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, width: 14 },
    LockedTopText: {
      marginLeft: 4,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    Action: { color: t.action },
    // design .setlist > .help: under a row, in line with its words
    RowHelp: { marginTop: 8, marginHorizontal: 16, paddingHorizontal: 12 },
    RowHelpNested: { marginLeft: 40 },
    // design .rm: 44 px trash button at the right end of a park row
    Rm: {
      width: 44,
      height: 44,
      marginRight: -10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // design .newpark: two labelled boxes and a + button
    NewPark: {
      flexDirection: isStacked() ? 'column' : 'row',
      marginTop: 12,
      marginHorizontal: 16,
      ...(isStacked() ? { gap: 8 } : null),
    },
    Box: {
      flex: 1,
      minHeight: 48,
      paddingHorizontal: 11,
      paddingVertical: 7,
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: 'transparent',
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    BoxNum: isStacked() ? {} : { flex: 0.8, marginRight: 8 },
    // large font: the two boxes and + go under each other, each as wide as the page
    BoxStacked: isStacked() ? { flex: 0 } : {},
    // design .field.active (board app-keyboard): a 1 px action edge while typing
    BoxFocus: { borderColor: t.action },
    BoxBad: { borderColor: t.missed },
    BoxLabel: { color: t.text3, fontSize: 12, lineHeight: 17 },
    BoxInput: {
      padding: 0,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      ...inputDrop,
    },
    AddBtn: {
      ...(isStacked() ? { minHeight: 48 } : { width: 48, marginLeft: 8 }),
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    // design account-park-incomplete: + dimmed until number and name are typed
    AddBtnOff: { opacity: 0.4 },
    // design .ferr: a red line with the fix, right under the box
    Err: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      marginHorizontal: 28,
    },
    // design .ferr svg: a 14 pt triangle next to the words (RnIcon has flex: 1)
    ErrIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, width: 14 },
    ErrText: { flex: 1, marginLeft: 4, color: t.missed, fontSize: 12 },
    Busy: { opacity: 0.5 },
    Spin: { marginRight: 8 },
    LogOut: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.lineStrong,
      borderRadius: t.btnRadius,
    },
    Acts: {
      marginTop: 8,
      paddingTop: 24,
      paddingHorizontal: 16,
      paddingBottom: 40,
      borderTopWidth: t.topRule ? 1 : 0,
      borderColor: t.line,
    },
    Primary: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    PrimaryRow: { flexDirection: 'row' },
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    // design account-update: Remove account centre 64 pt under Save's centre
    Remove: { height: 48, marginTop: 16, justifyContent: 'center' },
    RemoveText: {
      color: t.missed,
      fontSize: 16,
      fontWeight: '600',
      textAlign: 'center',
    },
  }),
)

// design: one Server field holds host and port ("pbx.example.com:8443")
const joinServer = (a?: Partial<Account>) =>
  a?.pbxHostname ? `${a.pbxHostname}${a.pbxPort ? `:${a.pbxPort}` : ''}` : ''
const withServer = <T extends Partial<Account>>(a: T) => ({
  ...a,
  pbxServer: joinServer(a),
})
const fromServer = (a: Account & { pbxServer?: string }): Account => {
  const { pbxServer, ...rest } = a
  if (pbxServer === undefined) {
    return rest
  }
  const s = pbxServer.trim()
  const i = s.lastIndexOf(':')
  return i > 0
    ? { ...rest, pbxHostname: s.slice(0, i), pbxPort: s.slice(i + 1) }
    : { ...rest, pbxHostname: s }
}

const trashPath =
  'M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19M8,9H16V19H8V9M15.5,4L14.5,3H9.5L8.5,4H5V6H19V4H15.5Z'
const addMp3Key = '__add_mp3__'


export const AccountCreateForm: FC<{
  updating?: Account
  onBack: Function
  onSave: Function
  footerLogout?: boolean
  title: string
  // the main button word (design: "Sign in" when it signs in after saving)
  submitLabel?: string
  // the PBX refused this form's sign-in: the banner says why, no help line, no Retry
  refused?: boolean
  // design account-field-error: sign in found no password, the Password line says so
  missingPassword?: boolean
  // a saved account's page: Remove sits under Save (the signed-out list has only rows)
  onRemove?(): void
}> = observer(props => {
  // the new park's number field: the next park starts there after Add
  const parkNumRef = useRef<{ focus(): void } | null>(null)
  const parkNameRef = useRef<{ focus(): void } | null>(null)
  const m = () => ({
    observable: {
      account: withServer({
        ...ctx.account.genEmptyAccount(),
        ...cloneDeep(withLinkMask(props.updating)),
      }),
      addingPark: { name: '', number: '' },
      parkDup: '',
      // which new-park box has the cursor: '' | 'num' | 'name'
      parkFocus: '',
      ringtoneOptions: [] as RingtoneOption[],
      preview: '',
      advanced: false,
      busy: false,
    },
    resetAllFields: () => {
      RnAlert.prompt({
        title: intl`Reset the form?`,
        message: intl`The fields go back to the saved account.`,
        onConfirm: () => {
          $.set('account', (p: Account) =>
            withServer({
              ...ctx.account.genEmptyAccount(),
              ...cloneDeep(withLinkMask(props.updating)),
              id: p.id,
            }),
          )
        },
        confirmText: intl`Reset`,
        danger: true,
      })
    },
    // explains the lpc foreground service in place (one line, board account-advanced);
    // a PBX that sends calls only through LPC warns in the turn-off confirm
    lpcDescription: () =>
      intl`Android: a direct encrypted connection to your PBX, for when Google's push is blocked. Android shows a notification while it is on.`,
    //
    onAddingParkSubmit: () => {
      $.set('account', (p: Account) => {
        p.parks = p.parks || []
        p.parkNames = p.parkNames || []
        if ($.addingPark.name && $.addingPark.number) {
          if (p.parkNames.length !== p.parks.length) {
            const { parkNames } = p
            p.parkNames = p.parks.map((_, i) => parkNames[i] || '')
          }
          if (p.parks.includes($.addingPark.number)) {
            $.parkDup = $.addingPark.number
            return p
          }
          p.parks.push($.addingPark.number)
          p.parkNames.push($.addingPark.name)
          $.addingPark = { name: '', number: '' }
          // on iPhone the Name field kept the cursor after Add, so the next
          // park number was typed into the Name box
          setTimeout(() => parkNumRef.current?.focus(), 0)
        }
        return p
      })
    },
    onAddingParkRemove: (i: number) => {
      RnAlert.prompt({
        title: intl`Remove park ${$.account.parks?.[i]}?`,
        message: $.account.parkNames?.[i] || '',
        confirmText: intl`Remove`,
        danger: true,
        onConfirm: () => {
          $.set('account', (p: Account) => {
            p.parks = p.parks?.filter((p0, i0) => i0 !== i)
            p.parkNames = p.parkNames?.filter((p0, i0) => i0 !== i)
            return p
          })
        },
      })
    },
    hasUnsavedChanges: () => {
      const a = withLinkMask(props.updating) || ctx.account.genEmptyAccount()
      if (!props.updating) {
        Object.assign(a, {
          id: $.account.id,
        })
      }
      return !isEqual(fromServer($.account), a)
    },
    onBackBtnPress: () => {
      if (!$.hasUnsavedChanges()) {
        props.onBack()
        return
      }
      RnAlert.prompt({
        title: intl`Discard changes?`,
        message: intl`Your changes to this account are not saved.`,
        onConfirm: props.onBack,
        confirmText: intl`Discard`,
        danger: true,
      })
    },
    onValidSubmit: async () => {
      const a = fromServer($.account)
      // design account-busy: a sign-in shows on its own button (Connecting…)
      $.busy = !!props.submitLabel
      try {
        await props.onSave(
          accountToSave(a, props.updating),
          $.hasUnsavedChanges(),
        )
      } finally {
        $.busy = false
      }
    },
    pickPhone: () =>
      RnPicker.open({
        title: intl`Phone`,
        help: intl`Use the phone number your administrator gave you.`,
        options: [1, 2, 3, 4].map(v => ({
          key: `${v}`,
          label: intl`Phone ${v}`,
        })),
        selectedKey: `${toPhoneIndex($.account.pbxPhoneIndex)}`,
        onSelect: (v: string) =>
          $.set('account', (p: Account) => {
            p.pbxPhoneIndex = v
            return p
          }),
      }),
    pickRingtone: () =>
      RnPicker.open({
        title: intl`Ringtone`,
        options: [
          ...(props.updating ? $.ringtoneOptions : $.ringtoneOptions.slice(1)),
          // design: adding an mp3 is the last row of the list it changes
          { key: addMp3Key, label: intl`Add an mp3 from files`, icon: mdiPlus },
        ],
        // design account-ringtone: Done, and how to hear a ringtone
        help: intl`Tap a ringtone to hear it.`,
        confirmLabel: intl`Done`,
        selectedKey: $.account.ringtone,
        onSelect: async (value: string) => {
          $.stopPreview()
          if (value === addMp3Key) {
            // board account-ringtone-error: the picker stays; a good file is a new ticked row
            await $.onUploadRingtone()
            return
          }
          $.preview = await validateRingtone(value, $.account)
        },
        onConfirm: async (value: string) =>
          value !== addMp3Key &&
          (await saveRingtoneSelection(value, undefined, $.account)),
        onDismiss: $.stopPreview,
      }),
    setSwitch: (k: 'turnAuto' | 'pushNotificationEnabled', v: boolean) =>
      $.set('account', (p: Account) => {
        p[k] = v
        return p
      }),
    onLpcChange: (v: boolean) => {
      const s = ctx.account.findDataSync($.account)?.lpcServer
      const setLpc = (on: boolean) =>
        $.set('account', (p: Account) => {
          p.lpcEnabled = on
          return p
        })
      if (v || !s?.available || s.optional) {
        setLpc(v)
        return
      }
      RnAlert.prompt({
        title: intl`Turn off the fallback connection?`,
        message: intl`Your PBX sends calls only through this connection. Without LPC, this phone may miss calls while the app is closed.`,
        confirmText: intl`Turn off`,
        danger: true,
        onConfirm: () => setLpc(false),
      })
    },
    onUploadRingtone: async () => {
      try {
        await handleUploadRingtone($.ringtoneOptions, (options, added) => {
          $.ringtoneOptions = options
          const add = RnPicker.currentRnPicker?.options.find(
            o => o.key === addMp3Key,
          )
          RnPicker.update({
            options: add ? [...options, add] : options,
            ...(added ? { selectedKey: added } : {}),
          })
        })
      } catch (err) {
        console.error('AccountCreateForm onUploadRingtone:', err)
      }
    },
    stopPreview: () => ($.preview = ''),
  })

  type M0 = ReturnType<typeof m>
  type M = Omit<M0, 'observable'> &
    M0['observable'] &
    ReturnType<typeof useStore>
  const $ = useStore(m) as any as M
  const [Form, submitForm] = useForm()

  useEffect(() => {
    if (props.missingPassword && !$.account.pbxPassword) {
      submitForm()
    }
  }, [$, props.missingPassword, submitForm])

  useEffect(() => {
    if (!props.footerLogout) {
      getRingtoneOptions().then(r => {
        $.ringtoneOptions = r
      })
    }
  }, [$, props.footerLogout])

  // Android Back on Advanced goes back to the form, not out of the app
  useEffect(
    () => ($.advanced ? addBackCloser(() => ($.advanced = false)) : undefined),
    [$, $.advanced],
  )
  // boards account-signin / account-busy: the form opened with no saved account is
  // titled 'Sign in' with no back link, and stays so after it saves the account.
  // Android has its system Back; on iPhone a swipe from the left edge goes back.
  // boards account-error / account-signin-failed: the same for the page of the
  // only saved account after its sign-in was refused or broke
  const [first] = useState(
    () =>
      (!props.updating && !ctx.account.accounts.length) ||
      (!!props.refused && ctx.account.accounts.length === 1),
  )
  const title = first ? intl`Sign in` : props.title
  const noBackLink = first
  useEffect(
    () =>
      noBackLink && !$.advanced ? addPageBack($.onBackBtnPress) : undefined,
    [$, noBackLink, $.advanced],
  )
  // Android Back on the form asks 'Discard changes?' like the back arrow (Advanced closes first)
  const dirty = $.hasUnsavedChanges()
  useEffect(
    () =>
      dirty && !$.advanced && !props.footerLogout
        ? addBackCloser($.onBackBtnPress)
        : undefined,
    [$, dirty, $.advanced, props.footerLogout],
  )

  const css = getCss()
  const locked = props.footerLogout
  const a = $.account
  const lan = useLocalNetwork(a?.pbxHostname)
  const n = a.parks?.length || 0
  const lpcHidden = isWeb || !isAndroid
  // design account-advanced: its own page (Back: the form), rows in the design look
  const advanced = (
    <>
      <SettingsSection title={intl`This phone`} />
      <SettingsRow
        label={intl`Phone`}
        value={intl`Phone ${toPhoneIndex(a.pbxPhoneIndex)}`}
        onPress={locked ? undefined : $.pickPhone}
      />
      {!isWeb && !locked && (
        <SettingsRow
          label={intl`Ringtone`}
          value={$.ringtoneOptions.find(o => o.key === a.ringtone)?.label}
          onPress={$.pickRingtone}
        />
      )}
      <SettingsSection title={intl`Connection`} />
      <SettingsSwitchRow
        label={intl`Use TURN automatically`}
        sub={intl`For calls through a firewall`}
        on={!!a.turnAuto}
        onChange={v => $.setSwitch('turnAuto', v)}
        disabled={locked}
      />
      {!isWeb && (
        <SettingsSwitchRow
          label={intl`Push notifications`}
          // design app-busy: 'Saving…' under the switch while the server saves it
          sub={
            ctx.account.pnSyncLoadingMap[a.id]
              ? intl`Saving…`
              : intl`Calls ring while the app is closed`
          }
          on={!!a.pushNotificationEnabled}
          onChange={v => $.setSwitch('pushNotificationEnabled', v)}
          disabled={locked}
          // design app-busy: the switch waits while the server saves it
          busy={!!ctx.account.pnSyncLoadingMap[a.id]}
        />
      )}
      {!lpcHidden && (
        <>
          <SettingsSwitchRow
            nested
            label={intl`Local connection (LPC)`}
            // design account-advanced-push-off: shows off while push is off (the saved value is kept)
            on={!!a.lpcEnabled && !!a.pushNotificationEnabled}
            onChange={$.onLpcChange}
            // subordinate to Push: lpc has no effect while push is off, since
            // syncPnToken removes every service in that case
            disabled={locked || !a.pushNotificationEnabled}
          />
          <RnText style={[css.Help, css.RowHelp, css.RowHelpNested]}>
            {!a.pushNotificationEnabled
              ? intl`Turn on Push notifications to use it.`
              : $.lpcDescription()}
          </RnText>
        </>
      )}
      <SettingsSwitchRow
        label='UC'
        sub={intl`Chat and colleagues' status`}
        on={!!a.ucEnabled}
        onChange={v =>
          $.set('account', (p: Account) => {
            p.ucEnabled = v
            return p
          })
        }
        disabled={locked}
      />
      {/* locked with no park number: nothing to see or add, so no empty title */}
      {!(locked && !n) && <SettingsSection title={intl`Park numbers (${n})`} />}
      {a.parks?.map((p, i) => (
        <SettingsRow
          key={i}
          label={p}
          sub={a.parkNames?.[i] || undefined}
          right={
            locked ? null : (
              <RnTouchableOpacity
                accessibilityLabel={intl`Remove`}
                onPress={() => $.onAddingParkRemove(i)}
                style={css.Rm}
              >
                <RnIcon path={trashPath} size={22} color={css.Help.color} />
              </RnTouchableOpacity>
            )
          }
        />
      ))}
      {!locked && (
        <>
          <View style={css.NewPark}>
            <View
              style={[
                css.Box,
                css.BoxNum,
                css.BoxStacked,
                $.parkFocus === 'num' && css.BoxFocus,
                !!$.parkDup && css.BoxBad,
              ]}
            >
              <RnText style={css.BoxLabel}>{intl`Park number`}</RnText>
              <RnTextInput
                ref={parkNumRef}
                returnKeyType='next'
                onFocus={() => ($.parkFocus = 'num')}
                onBlur={() => ($.parkFocus = '')}
                onSubmitEditing={() => parkNameRef.current?.focus()}
                // design account-advanced-no-parks: the empty field shows its name as a grey hint
                placeholder={intl`Park number`}
                placeholderTextColor={css.BoxLabel.color}
                value={$.addingPark.number}
                onChangeText={t => {
                  $.parkDup = ''
                  $.addingPark = {
                    ...$.addingPark,
                    number: t.replace(/[^\x00-\x7F]/g, ''),
                  }
                }}
                style={css.BoxInput}
              />
            </View>
            <View
              style={[
                css.Box,
                css.BoxStacked,
                $.parkFocus === 'name' && css.BoxFocus,
              ]}
            >
              <RnText style={css.BoxLabel}>{intl`Name`}</RnText>
              <RnTextInput
                ref={parkNameRef}
                onFocus={() => ($.parkFocus = 'name')}
                onBlur={() => ($.parkFocus = '')}
                placeholder={intl`Name`}
                placeholderTextColor={css.BoxLabel.color}
                value={$.addingPark.name}
                onChangeText={t =>
                  ($.addingPark = { ...$.addingPark, name: t })
                }
                onSubmitEditing={$.onAddingParkSubmit}
                style={css.BoxInput}
              />
            </View>
            <RnTouchableOpacity
              accessibilityLabel={intl`Add`}
              onPress={$.onAddingParkSubmit}
              disabled={!$.addingPark.number || !$.addingPark.name}
              style={[
                css.AddBtn,
                (!$.addingPark.number || !$.addingPark.name) && css.AddBtnOff,
              ]}
            >
              <RnIcon path={mdiPlus} size={22} color={css.Action.color} />
            </RnTouchableOpacity>
          </View>
          {$.parkDup ? (
            <View style={css.Err}>
              <RnIcon
                path={mdiAlert}
                size={14}
                color={css.ErrText.color}
                style={css.ErrIcon}
              />
              <RnText style={css.ErrText}>
                {intl`Park number ${$.parkDup} is already in the list`}
              </RnText>
            </View>
          ) : (
            <RnText style={[css.Help, css.RowHelp]}>
              {intl`Numbers set up on your PBX. They show when you park a call.`}
            </RnText>
          )}
        </>
      )}
    </>
  )

  if ($.advanced) {
    return (
      <Layout
        menu={locked ? 'settings' : undefined}
        backLabel={title}
        onBack={() => ($.advanced = false)}
        title={intl`Advanced`}
        noTopRule={locked}
      >
        {/* design account-advanced-locked: one line says why nothing can change */}
        {locked && (
          <View style={css.LockedTop}>
            <RnIcon
              path={mdiLock}
              size={14}
              color={css.Help.color}
              style={css.LockedTopIcon}
            />
            <RnText style={css.LockedTopText}>
              {intl`To change these, log out first.`}
            </RnText>
          </View>
        )}
        {advanced}
        {!isWeb && $.preview && (
          <PreviewRingtone source={$.preview} onFinished={$.stopPreview} />
        )}
      </Layout>
    )
  }

  // design account-busy: 'Connecting…' stays on the button until the PBX answers
  const busy = $.busy || (!!props.submitLabel && !!ctx.auth.signInFromFormId)
  // same rule as Layout's banner (noBanner={busy})
  const conn = getConnectionStatus()
  // boards v04-denied/v04-ok: the local network banner takes the banner's place (one state, one place)
  const lanDenied = !!props.updating && lan.state === 'denied'
  const bannerShown = !busy && !lanDenied && !!conn.signedInId && !!conn.message
  // board account-signin-failed: the sign-in broke on the way and signed out; signing in again hides it
  const broke =
    !!props.refused &&
    !busy &&
    !conn.signedInId &&
    !!a?.id &&
    ctx.account.signInBrokeId === a.id
  return (
    <Layout
      navRight={
        props.updating && !props.refused && !locked && $.hasUnsavedChanges()
          ? { label: intl`Reset`, onPress: $.resetAllFields }
          : undefined
      }
      menu={locked ? 'settings' : undefined}
      onAccessibilityEscape={noBackLink && isIos ? $.onBackBtnPress : undefined}
      backLabel={
        props.updating || ctx.account.accounts.length
          ? intl`Accounts`
          : undefined
      }
      onBack={
        noBackLink
          ? undefined
          : locked
            ? ctx.nav.goToPageSettingsAccounts
            : $.onBackBtnPress
      }
      subMenu={locked ? 'account' : undefined}
      title={title}
      bannerNoRetry={props.refused}
      noBanner={busy || lanDenied}
      // board account-signin-failed: its banner sits 8 higher than the first field
      noBottomGap={broke}
      noTopRule
    >
      {lanDenied && <LocalNetworkBanner onAllow={lan.allow} />}
      {!props.updating && !props.refused && (
        <RnText style={css.Help}>
          {intl`Enter the settings from your administrator.`}
        </RnText>
      )}
      {/* the header ends 12 px under the banner, the field adds 12 and the header space counts 8 more: pull 20 back (design: one 12 px gap) */}
      {broke && <SignInBrokeBanner />}
      {broke && <View style={css.BrokeGap} />}
      {/* busy hides the refused banner (noBanner): the -20 pull then hid the Server box top  */}
      {props.refused && !broke && (
        <View style={busy ? css.UpdateGap : css.RefusedGap} />
      )}
      {/* design account-update: the fields sit in the title block, 12 px under the title; the header's 8 px bottom space is not there */}
      {props.updating && !props.refused && !locked && (
        <View style={css.UpdateGap} />
      )}
      {/* design account-current: the first box (offline banner or Server) is 12 px under the title; measured on iPhone 32 before.
          -20 holds only with the banner in the header; online it hid the Server box top  */}
      {locked && <View style={bannerShown ? css.RefusedGap : css.UpdateGap} />}
      <View style={busy && css.Busy}>
        <Form
          $={$}
          fields={[
            {
              name: 'pbxServer',
              label: intl`Server`,
              rule: 'required|server',
            },
            {
              name: 'pbxTenant',
              label: intl`Tenant`,
            },
            {
              // autoFocus: true, // TODO: Animation issue
              name: 'pbxUsername',
              label: intl`User`,
              rule: 'required',
            },
            {
              secureTextEntry: true,
              name: 'pbxPassword',
              label: intl`Password`,
              rule: 'required',
              hidden: locked,
            },
          ].map(f => ({ ...f, boxed: true, disabled: locked }))}
          k='account'
          onValidSubmit={$.onValidSubmit}
        />
      </View>
      {!!props.updating && lan.state === 'allowed' && lan.allowedHere && (
        <LocalNetworkOk accountId={a?.id} />
      )}
      <SettingsRow label={intl`Advanced`} onPress={() => ($.advanced = true)} />
      {locked && (
        <>
          <RnText style={[css.Help, css.LockedHelp]}>
            {intl`To change these, log out first.`}
          </RnText>
          {!isWeb && (
            <SettingsRow
              label={intl`Open debug log`}
              onPress={ctx.nav.goToPageSettingsDebugFiles}
            />
          )}
        </>
      )}
      <View style={css.Acts}>
        {locked ? (
          <RnTouchableOpacity onPress={ctx.auth.signOut} style={css.LogOut}>
            <RnText style={css.RemoveText}>{intl`Log out`}</RnText>
          </RnTouchableOpacity>
        ) : (
          <RnTouchableOpacity
            disabled={busy}
            onPress={submitForm as () => void}
            style={[css.Primary, css.PrimaryRow]}
          >
            {busy && (
              <ActivityIndicator
                color={css.PrimaryText.color}
                size='small'
                style={css.Spin}
              />
            )}
            <RnText style={css.PrimaryText}>
              {busy ? intl`Connecting…` : props.submitLabel || intl`Save`}
            </RnText>
          </RnTouchableOpacity>
        )}
        {props.onRemove && (
          <RnTouchableOpacity onPress={props.onRemove} style={css.Remove}>
            <RnText style={css.RemoveText}>{intl`Remove account`}</RnText>
          </RnTouchableOpacity>
        )}
      </View>
      {!isWeb && $.preview && (
        <PreviewRingtone source={$.preview} onFinished={$.stopPreview} />
      )}
      {noBackLink && isIos && !$.advanced && (
        <EdgeSwipeBack onBack={$.onBackBtnPress} />
      )}
    </Layout>
  )
})
