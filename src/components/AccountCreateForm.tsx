import { cloneDeep, isEqual } from 'lodash'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiChevronRight } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { isAndroid, isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import type { RingtoneOption } from '#/utils/getRingtoneOptions'
import { getRingtoneOptions } from '#/utils/getRingtoneOptions'
import PreviewRingtone from '#/utils/PreviewRingtone'
import {
  handleUploadRingtone,
  saveRingtoneSelection,
  validateRingtone,
} from '#/utils/ringtonePicker'
import { useForm } from '#/utils/useForm'
import { useStore } from '#/utils/useStore'

const getCss = themed(t =>
  StyleSheet.create({
    RefusedGap: { marginTop: -20 },
    Help: {
      paddingHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    SetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      marginTop: 12,
      marginHorizontal: 16,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    SetLabel: { flex: 1, color: t.text, fontSize: 16, fontWeight: '500' },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    ChevronOpen: { transform: [{ rotate: '90deg' }] },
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
    PrimaryText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    Remove: { height: 48, marginTop: 12, justifyContent: 'center' },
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

const linkPasswordMask = '********'
const withLinkMask = (a?: Account) =>
  a?.pbxPasswordHash && !a.pbxPassword
    ? { ...a, pbxPassword: linkPasswordMask }
    : a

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
  // a saved account's page: Remove sits under Save (the signed-out list has only rows)
  onRemove?(): void
}> = observer(props => {
  const boxed = !props.footerLogout
  const m = () => ({
    observable: {
      account: (() => {
        const a = {
          ...ctx.account.genEmptyAccount(),
          ...cloneDeep(withLinkMask(props.updating)),
        }
        return boxed ? withServer(a) : a
      })(),
      addingPark: { name: '', number: '' },
      ringtoneOptions: [] as RingtoneOption[],
      preview: '',
      advanced: false,
    },
    isLinkAccount: () =>
      !!props.updating?.pbxPasswordHash && !props.updating?.pbxPassword,
    resetAllFields: () => {
      RnAlert.prompt({
        title: intl`Reset`,
        message: intl`Do you want to reset the form to the original data?`,
        onConfirm: () => {
          $.set('account', (p: Account) => {
            const a = {
              ...ctx.account.genEmptyAccount(),
              ...cloneDeep(withLinkMask(props.updating)),
              id: p.id,
            }
            return boxed ? withServer(a) : a
          })
        },
        confirmText: intl`RESET`,
      })
    },
    // explains the lpc foreground service in place. read from the cached server
    // capability because this form is editable only while signed out, where
    // ctx.auth.pbxConfig is not available
    lpcDescription: () => {
      const base = intl`Keeps a direct encrypted connection to your Brekeke PBX so incoming calls and messages arrive in real time when Google's push service is blocked or unreliable on your network. Android shows an ongoing notification while this connection is active.`
      const s = ctx.account.findDataSync($.account)?.lpcServer
      if (s?.available && !s.optional) {
        return `${base}\n${intl`Your PBX is set to deliver calls only through this connection. Turning it off may stop call notifications while the app is closed.`}`
      }
      return base
    },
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
            RnAlert.error({
              message: intlDebug`Park number ${$.addingPark.number} already exist`,
            })
            return p
          }
          p.parks.push($.addingPark.number)
          p.parkNames.push($.addingPark.name)
          $.addingPark = { name: '', number: '' }
        }
        return p
      })
    },
    onAddingParkRemove: (i: number) => {
      RnAlert.prompt({
        title: intl`Remove park`,
        message: (
          <>
            <RnText small>
              Park {i + 1}: {$.account.parks?.[i]} - {$.account.parkNames?.[i]}
            </RnText>
            <View />
            <RnText>{intl`Do you want to remove this park?`}</RnText>
          </>
        ),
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
        title: intl`Discard changes`,
        message: intl`Do you want to discard all unsaved changes and go back?`,
        onConfirm: props.onBack,
        confirmText: intl`DISCARD`,
      })
    },
    onValidSubmit: () => {
      const a = fromServer($.account)
      if ($.isLinkAccount() && a.pbxPassword === linkPasswordMask) {
        props.onSave({ ...a, pbxPassword: '' }, $.hasUnsavedChanges())
        return
      }
      const typed =
        !!a.pbxPassword && a.pbxPassword !== (props.updating?.pbxPassword || '')
      props.onSave(
        typed && a.pbxPasswordHash ? { ...a, pbxPasswordHash: '' } : a,
        $.hasUnsavedChanges(),
      )
    },
    onUploadRingtone: async () => {
      try {
        await handleUploadRingtone($.ringtoneOptions, options => {
          $.ringtoneOptions = options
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
    if (!props.footerLogout) {
      getRingtoneOptions().then(r => {
        $.ringtoneOptions = r
      })
    }
  }, [$, props.footerLogout])

  const getDropDown = () => {
    let d = [
      {
        label: intl`Reset form`,
        onPress: $.resetAllFields,
      },
    ]
    if (!isWeb) {
      d = [
        {
          label: intl`Select local mp3 as ringtone`,
          onPress: $.onUploadRingtone,
        },
        ...d,
      ]
    }
    return d
  }

  const css = getCss()
  type F = { name?: string; hidden?: boolean; isGroup?: boolean; type?: string }
  const withAdvanced = (f: F, i: number, all: F[]): object[] => {
    if (!boxed) {
      return [f]
    }
    const p = all.findIndex(x => x.name === 'pbxPassword')
    if (i < p) {
      return f.isGroup ? [] : [{ ...f, boxed }]
    }
    if (i > p) {
      return [
        {
          ...f,
          boxed: !f.isGroup && f.type !== 'PARK',
          hidden: f.hidden || !$.advanced,
        },
      ]
    }
    return [
      { ...f, boxed },
      {
        element: (
          <RnTouchableOpacity
            onPress={() => ($.advanced = !$.advanced)}
            style={css.SetRow}
          >
            <RnText style={css.SetLabel}>{intl`Advanced`}</RnText>
            <RnIcon
              path={mdiChevronRight}
              color={css.Help.color}
              style={[css.Chevron, $.advanced && css.ChevronOpen]}
            />
          </RnTouchableOpacity>
        ),
      },
    ]
  }

  return (
    <Layout
      description={
        props.updating
          ? `${props.updating.pbxUsername} - ${props.updating.pbxHostname}`
          : intl`Create a new sign in account`
      }
      dropdown={
        props.footerLogout
          ? [
              ...(ctx.auth.isConnFailure()
                ? [
                    {
                      label: intl`Reconnect to server`,
                      onPress: ctx.auth.resetFailureStateIncludePbxOrUc,
                    },
                  ]
                : []),
              ...(!isWeb
                ? [
                    {
                      label: intl`Open debug log`,
                      onPress: ctx.nav.goToPageSettingsDebugFiles,
                    },
                  ]
                : []),
              {
                label: intl`Logout`,
                onPress: ctx.auth.signOut,
                danger: true,
              },
            ]
          : props.updating && !props.refused
            ? getDropDown()
            : undefined
      }
      menu={props.footerLogout ? 'settings' : undefined}
      backLabel={props.footerLogout ? intl`Accounts` : undefined}
      onBack={
        props.footerLogout ? ctx.nav.goToPageSettingsAccounts : $.onBackBtnPress
      }
      subMenu={props.footerLogout ? 'account' : undefined}
      title={props.title}
      bannerNoRetry={props.refused}
      noTopRule={boxed}
    >
      {boxed && !props.refused && (
        <RnText style={css.Help}>
          {intl`Enter the settings from your administrator.`}
        </RnText>
      )}
      {/* the header ends 12 px under the banner, the field adds 12 and the header space counts 8 more: pull 20 back (design: one 12 px gap) */}
      {props.refused && <View style={css.RefusedGap} />}
      <Form
        $={$}
        fields={[
          {
            isGroup: true,
            label: 'PBX',
          },
          ...(boxed
            ? [
                {
                  name: 'pbxServer',
                  label: intl`Server`,
                  rule: 'required|server',
                },
              ]
            : [
                {
                  disabled: props.footerLogout,
                  name: 'pbxHostname',
                  label: intl`HOSTNAME`,
                  rule: 'required|hostname',
                },
                {
                  disabled: props.footerLogout,
                  keyboardType: 'numeric',
                  name: 'pbxPort',
                  label: intl`PORT`,
                  rule: 'required|port',
                },
              ]),
          {
            disabled: props.footerLogout,
            name: 'pbxTenant',
            label: boxed ? intl`Tenant` : intl`TENANT`,
          },
          {
            // autoFocus: true, // TODO: Animation issue
            disabled: props.footerLogout,
            name: 'pbxUsername',
            label: boxed ? intl`User` : intl`USERNAME`,
            rule: 'required',
          },
          {
            disabled: props.footerLogout,
            secureTextEntry: true,
            name: 'pbxPassword',
            label: boxed ? intl`Password` : intl`PASSWORD`,
            rule: 'required',
          },
          {
            disabled: props.footerLogout,
            type: 'RnPicker',
            name: 'pbxPhoneIndex',
            label: intl`PHONE`,
            rule: 'required',
            options: [1, 2, 3, 4].map(v => ({
              key: `${v}`,
              label: intl`Phone ${v}`,
            })),
          },
          {
            disabled: props.footerLogout,
            type: 'Switch',
            name: 'turnAuto',
            label: intl`USE TURN AUTOMATICALLY`,
          },
          {
            disabled: props.footerLogout,
            type: 'Switch',
            name: 'pushNotificationEnabled',
            label: intl`PUSH NOTIFICATION`,
            hidden: isWeb,
          },
          {
            // subordinate to PUSH NOTIFICATION: lpc has no effect while push is
            // off, since syncPnToken removes every service in that case
            disabled: props.footerLogout || !$.account.pushNotificationEnabled,
            nested: true,
            type: 'Switch',
            name: 'lpcEnabled',
            label: intl`FALLBACK LOCAL CONNECTION (LPC)`,
            hidden: isWeb || !isAndroid,
            description: $.lpcDescription(),
            onValueChange: (v: boolean) => {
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
                title: intl`Warning`,
                message: intl`Without LPC, this phone may miss calls while the app is closed.`,
                confirmText: intl`TURN OFF`,
                onConfirm: () => setLpc(false),
              })
            },
          },
          {
            isGroup: true,
            label: 'UC',
            hasMargin: true,
          },
          {
            disabled: props.footerLogout,
            type: 'Switch',
            name: 'ucEnabled',
            label: 'UC',
            onValueChange: (v: boolean) => {
              $.set('account', (p: Account) => {
                p.ucEnabled = v
                return p
              })
            },
          },
          {
            isGroup: true,
            label: intl`PARKS (${$.account.parks?.length})`,
            hasMargin: true,
          },
          ...($.account.parks?.map((p, i) => {
            const parkName = $.account.parkNames?.[i]
            return {
              disabled: true,
              name: `parks[${i}]`,
              type: 'PARK',
              value: `${p} ${parkName ? '- ' + parkName : ''}`,
              label: intl`PARK ${i + 1}`,
              onRemoveBtnPress: props.footerLogout
                ? null
                : () => $.onAddingParkRemove(i),
            }
          }) || []),
          ...(props.footerLogout
            ? []
            : [
                {
                  name: 'parks[new]',
                  label: intl`NEW PARK`,
                  type: 'PARK',
                  value: $.addingPark,
                  onValueChange: (v: { number: string; name?: string }) =>
                    $.set('addingPark', v),
                  onCreateBtnPress: $.onAddingParkSubmit,
                },
              ]),
          {
            isGroup: true,
            label: intl`Ringtone`,
            hasMargin: true,
            hidden: isWeb || props.footerLogout,
          },
          {
            disabled: props.footerLogout,
            type: 'RnPicker',
            label: intl`INCOMING CALL RINGTONE`,
            name: 'ringtone',
            options: !props.updating
              ? $.ringtoneOptions.slice(1)
              : $.ringtoneOptions,
            hidden: isWeb || props.footerLogout,
            onConfirm: async (value: string) =>
              await saveRingtoneSelection(value, undefined, $.account),
            onValueChange: async (value: string) => {
              $.stopPreview()
              const r = await validateRingtone(value, $.account)
              $.preview = r
            },
            onDismiss: $.stopPreview,
          },
        ].flatMap(withAdvanced)}
        k='account'
        onValidSubmit={$.onValidSubmit}
      />
      {boxed && (
        <View style={css.Acts}>
          <RnTouchableOpacity
            onPress={submitForm as () => void}
            style={css.Primary}
          >
            <RnText style={css.PrimaryText}>
              {props.submitLabel || intl`Save`}
            </RnText>
          </RnTouchableOpacity>
          {props.onRemove && (
            <RnTouchableOpacity onPress={props.onRemove} style={css.Remove}>
              <RnText style={css.RemoveText}>{intl`Remove account`}</RnText>
            </RnTouchableOpacity>
          )}
        </View>
      )}
      {!isWeb && $.preview && (
        <PreviewRingtone source={$.preview} onFinished={$.stopPreview} />
      )}
    </Layout>
  )
})
