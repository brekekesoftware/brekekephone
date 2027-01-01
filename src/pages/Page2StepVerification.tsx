import { autorun } from 'mobx'
import { observer } from 'mobx-react'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  Animated,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'

import {
  mdiAlertCircle,
  mdiAlertCircleOutline,
  mdiClose,
  mdiCloudOffOutline,
} from '#/assets/icons'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTextInput } from '#/components/RnTextInput'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import { isAndroid, isIos, isWeb } from '#/config'
import { isEmbed } from '#/embed/polyfill'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnAlertRoot } from '#/stores/RnAlertRoot'
import { themed } from '#/stores/themeStore'
import { useAnimationOnDidMount } from '#/utils/animation'
import { boxHeight } from '#/utils/largeFont'
import { getPublicIp } from '#/utils/publicIpAddress'

const WEB_CONTAINER_MAX_WIDTH = 480

// design settings-mfa-*: the app's page head, a boxed code field, one button
const getCss = themed(t =>
  StyleSheet.create({
    ModalContainer: {
      ...StyleSheet.absoluteFill,
      backgroundColor: t.bg,
    },
    Header: {
      paddingTop: 12,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderColor: t.line,
    },
    Close: { width: 44, height: 44, justifyContent: 'center', marginLeft: 6 },
    Title: {
      paddingTop: 8,
      paddingHorizontal: 16,
      color: t.text,
      fontSize: 30,
      lineHeight: 36,
      fontWeight: 'bold',
    },
    Help: {
      marginTop: 12,
      paddingHorizontal: 16,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
    },
    Body: { flexGrow: 1, paddingTop: 12, paddingHorizontal: 16 },
    Box: {
      paddingTop: 10,
      paddingBottom: 8,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    BoxLabel: {
      color: t.text3,
      fontSize: 12,
      lineHeight: 17,
      textAlign: 'center',
    },
    Input: {
      padding: 0,
      color: t.text,
      fontSize: 24,
      lineHeight: 32,
      fontWeight: '600',
      letterSpacing: 6,
      textAlign: 'center',
    },
    // design .banner in the form: a warning icon, what went wrong, what to do
    Err: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    // RnIcon is flex: 1 by default: without a fixed width the icon took half the row on the iPhone
    ErrIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20 },
    ResendIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 16, width: 16 },
    ErrTexts: { flex: 1, marginLeft: 12 },
    ErrTitle: { color: t.text, fontSize: 14, fontWeight: '600' },
    ErrHelp: { color: t.text2, fontSize: 14, lineHeight: 20 },
    Warn: { color: t.warn },
    Button: {
      flexDirection: 'row',
      ...boxHeight(48),
      paddingHorizontal: 12,
      marginTop: 16,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      backgroundColor: t.accent,
    },
    ButtonText: { color: t.onAccent, fontSize: 16, fontWeight: '600' },
    Busy: { opacity: 0.5 },
    Off: { opacity: 0.4 },
    Spin: { marginRight: 8 },
    // Android measured the label too narrow after a re-render and broke it as
    // 'Verif / y': without the spinner the label takes the whole button
    Fill: { flex: 1, textAlign: 'center' },
    Resend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: 14,
    },
    ResendText: { color: t.text2, fontSize: 14 },
    ResendLink: { color: t.action, fontSize: 14, fontWeight: '600' },
  }),
)

// offline: board settings-mfa-failed (offline icon); expired: board settings-mfa-expired (the main button resends)
// start: board settings-mfa-start-failed (no code was sent: no box, Try again asks for one)
type ErrState = {
  title: string
  help?: string
  offline?: boolean
  expired?: boolean
  start?: boolean
} | null

export const Page2StepVerification = observer(() => {
  const { width: windowWidth, fontScale } = useWindowDimensions()
  const safeInsets = useContext(SafeAreaInsetsContext)

  const innerStyle = useMemo(
    () => ({
      width: '100%' as const,
      maxWidth: isWeb ? WEB_CONTAINER_MAX_WIDTH : undefined,
      alignSelf: 'center' as const,
      paddingHorizontal: isWeb ? 16 : windowWidth * 0.025,
    }),
    [windowWidth],
  )

  const [otp, setOtp] = useState('')
  // design settings-mfa-busy: the button that works shows it
  const [isLoading, setLoading] = useState<false | 'verify' | 'resend'>(false)
  const [account, setAccount] = useState<Account | null>(null)
  const [err, setErr] = useState<ErrState>(null)
  const [resendErr, setResendErr] = useState('')
  const accountRef = useRef<Account | null>(null)

  const anim = useAnimationOnDidMount({
    opacity: [0, 1],
  })

  // design: a wrong code sits under the field; a failed resend on the Resend line; a sent code is a toast
  const showToast = (msg: string, type: 'err' | 'info' | 'resend') => {
    if (type === 'info') {
      // always: the 2-step page shows while the PBX sign-in waits for the code, so the
      // connection status has a message and toastStore.show would drop the toast (board settings-mfa-sent)
      ctx.toast.info(msg, undefined, true)
    } else if (type === 'resend') {
      setResendErr(msg)
    } else {
      setErr({ title: msg })
    }
  }

  const dismissToast = () => {
    setErr(null)
    setResendErr('')
  }

  useEffect(() => {
    const id = ctx.mfa.accountId
    const ca = id ? ctx.account.accounts.find(a => a.id === id) : null
    if (ca) {
      accountRef.current = ca
      setAccount(ca)
      // Surface server error from mfa/start FAILED (e.g. "No email address.").
      // When present, no OTP session exists so verify will not work — user
      // should read the error and dismiss via the back button.
      if (ctx.mfa.error) {
        setErr({
          title: ctx.mfa.error,
          help: intl`Ask your administrator to check the email of this account, then try again.`,
          start: true,
        })
      }
    } else {
      showToast(intl`Account does not exist`, 'err')
    }

    // TC-14: detect incoming call while modal is open → defer MFA, hide modal
    const disposeAutorun = autorun(() => {
      if (ctx.call.calls.length > 0) {
        const a = accountRef.current
        if (a && ctx.mfa.isShowing(a.id)) {
          ctx.account.setMFAPendingAfterCallsId(a.id)
          void ctx.account.setMFAPending(a, false)
        }
      }
    })

    return () => {
      disposeAutorun()
      const a = accountRef.current
      if (a && ctx.mfa.isShowing(a.id)) {
        if (ctx.call.calls.length > 0) {
          ctx.account.setMFAPendingAfterCallsId(a.id)
        }
        // reset() resolves any pending waitComplete() promises with false,
        // avoiding the 10min timeout hang that hide() would cause.
        ctx.mfa.reset()
      }
    }
  }, [])

  // board settings-mfa-failed: no connection, the check FAILED or threw: one block, not a toast
  const checkFailed = () =>
    setErr({
      title: intl`Couldn’t check the code`,
      help: intl`Check the connection, then tap Verify again.`,
      offline: true,
    })

  const noCode = !err?.expired && !otp.trim()
  const onVerify = async () => {
    dismissToast()
    if (!account) {
      showToast(intl`Account does not exist`, 'err')
      return
    }
    // Verify is off until a code is typed (noCode)
    if (!otp.trim()) {
      return
    }
    if (ctx.mfa.connectionLost) {
      checkFailed()
      return
    }
    setLoading('verify')
    try {
      const status = await ctx.account.mfaCheck(account, otp)
      // board settings-mfa-expired: the main button gets a new code
      if (status === 'NO_SESSION') {
        setErr({
          title: intl`Code expired`,
          help: intl`This code can no longer be used. Get a new code, then type it here.`,
          expired: true,
        })
        return
      }
      if (status === 'FAILED') {
        checkFailed()
        return
      }
      if (status !== 'OK') {
        setErr({
          title: intl`Wrong code`,
          help: intl`Check the newest email, or resend a new code.`,
        })
        return
      }

      const payload = {
        tenant: account.pbxTenant,
        user: account.pbxUsername,
        ip_address: await getPublicIp(),
        user_agent: isWeb ? navigator.userAgent : 'react-native',
      }
      const skipReconnect = ctx.mfa.skipReconnect
      const c = await ctx.account.createMFADeviceToken(
        payload,
        account,
        skipReconnect,
      )
      if (!c) {
        checkFailed()
        return
      }
      const hadAwaiters = ctx.mfa.complete()
      if (!hadAwaiters) {
        ctx.nav.goToPageIndex()
      }
    } catch (e) {
      console.error('onVerify error:', e)
      checkFailed()
    } finally {
      setLoading(false)
    }
  }

  const resendNewCode = async () => {
    // no code was sent yet: a new failure stays in the banner, not on the Resend line
    const start = err?.start
    const resendFailed = (msg: string) => {
      if (start) {
        setErr({ ...err, title: msg })
      } else {
        showToast(msg, 'resend')
      }
    }
    // board settings-mfa-start-retrying: the page stays "no code" until one is sent
    if (!start) {
      dismissToast()
    }
    if (ctx.mfa.connectionLost) {
      resendFailed(intl`Couldn't send a new code.`)
      return
    }
    setLoading('resend')
    if (!account) {
      return
    }
    const d = await ctx.account.mfaDelete(account)
    if (d) {
      setOtp('')
      try {
        const result = await ctx.account.mfaStart(account)
        if (result === 'none') {
          ctx.mfa.reset()
          return
        }
        if (!result || (typeof result === 'object' && 'error' in result)) {
          const error =
            typeof result === 'object' && 'error' in result
              ? result.error
              : intl`Couldn't send a new code.`
          if (isEmbed) {
            ctx.mfa.show(account.id, { error })
          }
          resendFailed(error)
          return
        }
        if (isEmbed) {
          if (typeof result === 'object') {
            ctx.mfa.show(account.id, { type: result.type, url: result.url })
          } else {
            ctx.mfa.show(account.id)
          }
        }
        dismissToast()
        showToast(intl`A new code was sent to your email`, 'info')
      } catch (e) {
        console.error('mfaStart failed:', e)
        const error = intl`Couldn't send a new code.`
        if (isEmbed) {
          ctx.mfa.show(account.id, { error })
        }
        resendFailed(error)
      } finally {
        setLoading(false)
      }
    } else {
      const error = intl`Couldn't send a new code.`
      if (isEmbed) {
        ctx.mfa.show(account.id, { error })
      }
      resendFailed(error)
      setLoading(false)
    }
  }

  const onBack = async () => {
    if (account && ctx.account.keySessionMFA) {
      await ctx.account.mfaDelete(account)
    }
    ctx.account.disableUnsyncedPushNotification(account ?? undefined)
    // Sync: cancel + signOut in same tick so MobX batches the state transitions
    // into a single render. Avoids a brief flash where modal has unmounted but
    // signedInId/sipState still show "Internet connection failed" banner.
    ctx.mfa.cancel()
    ctx.auth.signOut()
    // Persist pending=false after UI has updated (stale state self-heals via
    // handleMFA's stale pending reset on next sign-in).
    if (account) {
      void ctx.account.setMFAPending(account, false)
    }
  }

  // design settings-mfa-close: stopping signs out and the code is lost, so ask first
  const onClose = () =>
    RnAlert.prompt({
      title: intl`Stop signing in?`,
      message: intl`You go back to the account list. Next time you need a new code.`,
      confirmText: intl`Stop signing in`,
      danger: true,
      dismissText: intl`Cancel`,
      onConfirm: onBack,
    })

  const css = getCss()
  return (
    <Animated.View
      style={[
        css.ModalContainer,
        {
          opacity: anim.opacity,
          top: safeInsets?.top ?? 0,
          bottom: -(safeInsets?.bottom ?? 0),
        },
      ]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={isIos ? 'padding' : 'height'}
        // the page starts at the safe-area top; 100 left an empty band that cut the Resend line
        keyboardVerticalOffset={isIos ? (safeInsets?.top ?? 0) : 0}
      >
        <View style={[innerStyle, { flex: 1 }]}>
          <View style={css.Header}>
            <RnTouchableOpacity
              accessibilityLabel={intl`Close`}
              onPress={onClose}
              style={css.Close}
            >
              <RnIcon size={26} path={mdiClose} color={css.ResendLink.color} />
            </RnTouchableOpacity>
            <RnText style={css.Title}>{intl`2-Step Verification`}</RnText>
            <RnText style={css.Help}>
              {err?.start
                ? intl`No code was sent to your email.`
                : intl`We sent a 6-digit code to your email. Enter it to sign in.`}
            </RnText>
          </View>
          <ScrollView
            contentContainerStyle={css.Body}
            keyboardShouldPersistTaps='handled'
          >
            {!err?.start && (
              <View style={css.Box}>
                <RnText
                  style={css.BoxLabel}
                >{intl`Authentication code`}</RnText>
                <RnTextInput
                  value={otp}
                  onChangeText={t => {
                    setErr(null)
                    setOtp(t)
                  }}
                  keyboardType='numeric'
                  // Android made the empty field two lines tall: keep it at its one 32 line
                  style={[css.Input, isAndroid && { height: 32 * fontScale }]}
                />
              </View>
            )}
            {err && (
              <View style={css.Err}>
                <RnIcon
                  path={err.offline ? mdiCloudOffOutline : mdiAlertCircle}
                  size={20}
                  color={css.Warn.color}
                  style={css.ErrIcon}
                />
                <View style={css.ErrTexts}>
                  <RnText style={css.ErrTitle}>{err.title}</RnText>
                  {!!err.help && (
                    <RnText style={css.ErrHelp}>{err.help}</RnText>
                  )}
                </View>
              </View>
            )}
            {err?.start ? (
              <RnTouchableOpacity
                disabled={!!isLoading}
                onPress={resendNewCode}
              >
                {/* Android fades the label apart from its button without this, so it was hard to read */}
                <View
                  needsOffscreenAlphaCompositing
                  style={[css.Button, !!isLoading && css.Busy]}
                >
                  {isLoading === 'resend' && (
                    <ActivityIndicator
                      size='small'
                      color={css.ButtonText.color}
                      style={css.Spin}
                    />
                  )}
                  {/* board settings-mfa-start-retrying: the button says what happens */}
                  <RnText
                    style={[
                      css.ButtonText,
                      isLoading !== 'resend' && css.Fill,
                    ]}
                  >
                    {isLoading === 'resend'
                      ? intl`Sending a new code…`
                      : intl`Try again`}
                  </RnText>
                </View>
              </RnTouchableOpacity>
            ) : (
              <RnTouchableOpacity
                disabled={!!isLoading || noCode}
                onPress={err?.expired ? resendNewCode : onVerify}
              >
                <View
                  needsOffscreenAlphaCompositing
                  style={[
                    css.Button,
                    isLoading === 'verify' && css.Busy,
                    noCode && css.Off,
                  ]}
                >
                  {isLoading === 'verify' && (
                    <ActivityIndicator
                      size='small'
                      color={css.ButtonText.color}
                      style={css.Spin}
                    />
                  )}
                  <RnText
                    style={[
                      css.ButtonText,
                      isLoading !== 'verify' && css.Fill,
                    ]}
                  >
                    {isLoading === 'verify'
                      ? intl`Verifying…`
                      : err?.expired
                        ? intl`Resend a new code`
                        : intl`Verify`}
                  </RnText>
                </View>
              </RnTouchableOpacity>
            )}
            {/* board settings-mfa-expired: Resend is the main button, the line under it goes */}
            {!err?.expired && !err?.start && (
              <View style={[css.Resend, isLoading === 'verify' && css.Busy]}>
                {isLoading === 'resend' ? (
                  // board settings-mfa-resending: the tapped line shows the wait
                  <>
                    <ActivityIndicator
                      size='small'
                      color={css.ResendText.color}
                      style={css.ResendIcon}
                    />
                    <RnText style={css.ResendText}>
                      {' '}
                      {intl`Sending a new code…`}
                    </RnText>
                  </>
                ) : resendErr ? (
                  <>
                    <RnIcon
                      path={mdiAlertCircleOutline}
                      size={16}
                      color={css.Warn.color}
                      style={css.ResendIcon}
                    />
                    <RnText style={css.ResendText}> {resendErr} </RnText>
                  </>
                ) : (
                  <RnText style={css.ResendText}>
                    {intl`Can't find your code?`}{' '}
                  </RnText>
                )}
                {isLoading !== 'resend' && (
                  <RnTouchableOpacity
                    disabled={!!isLoading}
                    onPress={resendNewCode}
                  >
                    <RnText style={css.ResendLink}>
                      {resendErr ? intl`Try again` : intl`Resend a new code`}
                    </RnText>
                  </RnTouchableOpacity>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {/* this page covers the app's alert root: the ask has to show above it */}
      <RnAlertRoot />
    </Animated.View>
  )
})
