import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { mdiCamera, mdiLock, mdiSpark } from '#/assets/icons'
import { CardDenied, CardFailed, CardScan } from '#/components/CardScan'
import { Layout } from '#/components/Layout'
import {
  RnIcon,
  RnText,
  RnTextInput,
  RnTouchableOpacity,
} from '#/components/Rn'
import type { Phonebook } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import type { CardFields } from '#/utils/aiCard'
import { cardKeys } from '#/utils/aiCard'
import { addBackCloser } from '#/utils/backCloser'
import { inputDrop } from '#/utils/inputDrop'
import { boxHeight } from '#/utils/largeFont'

// design ai-card-start / ai-card-form: New entry with the 7 fields a card has,
//   an empty field shows its name inside, a filled one shows it small above
const getCss = themed(t =>
  StyleSheet.create({
    Form: { paddingHorizontal: 16, paddingBottom: 24 },
    Scan: {
      ...boxHeight(48),
      // the header's 8 px under the title: 20 px in all, like the design
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    // a number basis: RnIcon's flex: 1 with basis 'auto' is a 0 px box on iOS
    ScanIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 20,
      width: 20,
      height: 20,
      marginRight: 8,
    },
    ScanText: { color: t.action, fontSize: 16, fontWeight: '600' },
    // design ai-card-reading (.progress): outlined bar, a light fill on the left
    Progress: {
      ...boxHeight(48),
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      // the board draws the edge inside its 16
      paddingHorizontal: 15,
      overflow: 'hidden',
      borderRadius: t.btnRadius,
      borderWidth: 1,
      borderColor: t.lineStrong,
    },
    Fill: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      width: '40%',
      backgroundColor: t.accentWeak,
    },
    ProgressIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 16,
      width: 16,
      height: 16,
      marginRight: 4,
    },
    ProgressText: {
      color: t.text,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Card: {
      marginTop: 4,
      padding: 16,
      borderRadius: t.radiusLg,
      backgroundColor: t.cardBg,
      ...(t.cardRing ? { borderWidth: 1, borderColor: t.line } : {}),
    },
    Hd: { flexDirection: 'row', alignItems: 'center' },
    HdIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 20,
      width: 20,
      height: 20,
      marginRight: 8,
    },
    HdText: {
      flex: 1,
      color: t.text,
      fontSize: 15,
      lineHeight: 21,
      fontWeight: '700',
    },
    Priv: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    PrivIcon: {
      flexGrow: 0,
      flexShrink: 0,
      flexBasis: 14,
      width: 14,
      height: 14,
      marginHorizontal: 3,
      marginRight: 11,
    },
    PrivText: { color: t.text3, fontSize: 12, lineHeight: 17 },
    Two: { flexDirection: 'row' },
    Gap: { width: 8 },
    Field: {
      flex: 1,
      minHeight: 56,
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      justifyContent: 'center',
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Label: { color: t.text3, fontSize: 12, lineHeight: 17, marginBottom: 2 },
    // design body line height 1.4: a filled field is 57 px
    Input: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      padding: 0,
      ...inputDrop,
    },
  }),
)

type Key = (typeof cardKeys)[number]
const infoKey: { [k in Key]: string } = {
  last: '$lastname',
  first: '$firstname',
  company: '$company',
  title: '$title',
  work: '$tel_work',
  mobile: '$tel_mobile',
  email: '$email',
}
const empty = () => Object.fromEntries(cardKeys.map(k => [k, ''])) as CardFields
type CardState = '' | 'reading' | 'filled' | 'failed'

export const PagePhonebookCreate: FC<{ phonebook?: string }> = observer(p => {
  const css = getCss()
  const [f, setF] = useState(empty)
  const [scan, setScan] = useState(false)
  const [denied, setDenied] = useState(false)
  const [card, setCard] = useState<CardState>('')
  const typed = cardKeys.some(k => f[k].trim())
  const label: { [k in Key]: string } = {
    last: intl`Last name`,
    first: intl`First name`,
    company: intl`Company`,
    title: intl`Job title`,
    work: intl`Work phone`,
    mobile: intl`Mobile`,
    email: intl`Email`,
  }

  const onBack = () => {
    if (!typed) {
      ctx.nav.backToPageContactPhonebook()
      return
    }
    RnAlert.prompt({
      title: intl`Discard changes?`,
      message: intl`Your changes to this entry will be lost.`,
      onConfirm: ctx.nav.backToPageContactPhonebook,
      confirmText: intl`Discard`,
      danger: true,
    })
  }
  // Android Back asks 'Discard changes?' like the back arrow (the page is on the stack: Back popped it)
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack
  useEffect(
    () => (typed ? addBackCloser(() => onBackRef.current()) : undefined),
    [typed],
  )
  const save = async () => {
    // board contacts-pb-save-failed: the page stays with what was typed, a toast says so
    if (!ctx.pbx.client || ctx.auth.pbxState !== 'success') {
      ctx.contact.pbSaveFailed(new Error('PBX not connected'))
      return
    }
    const info: { [k: string]: string } = { $lang: ctx.intl.locale }
    cardKeys.forEach(k => {
      if (f[k].trim()) {
        info[infoKey[k]] = f[k].trim()
      }
    })
    const contact = {
      display_name: ctx.contact
        .getManagerContact(info.$lang)
        ?.toDisplayName(info),
      phonebook: p.phonebook || '',
      shared: false, // admin can't login on brekeke phone => share = false
      info,
    } as Phonebook
    const r = await ctx.pbx.setContact(contact).catch((err: unknown) => {
      ctx.contact.pbSaveFailed(err)
      return null
    })
    if (r === undefined) {
      ctx.contact.pbSaveFailed(new Error('setContact: no PBX client'))
    }
    if (!r) {
      return
    }
    ctx.contact.upsertPhonebook({ ...contact, id: r.aid })
    ctx.nav.goToPageContactPhonebook()
  }
  const onPhoto = async (uri: string) => {
    setScan(false)
    setCard('reading')
    try {
      const r = await ctx.ai.readCard(uri)
      setF(o => {
        const n = { ...o }
        cardKeys.forEach(k => {
          n[k] = r[k] || o[k]
        })
        return n
      })
      setCard('filled')
    } catch (err) {
      console.log('card read failed', err)
      setCard('failed')
    }
  }

  const field = (k: Key) => (
    <View style={css.Field}>
      {!!f[k] && <RnText style={css.Label}>{label[k]}</RnText>}
      <RnTextInput
        keyboardType={
          k === 'work' || k === 'mobile'
            ? 'phone-pad'
            : k === 'email'
              ? 'email-address'
              : 'default'
        }
        onChangeText={(v: string) => setF(o => ({ ...o, [k]: v }))}
        placeholder={label[k]}
        placeholderTextColor={css.Label.color}
        style={css.Input}
        value={f[k]}
      />
    </View>
  )
  const two = (a: Key, b: Key) => (
    <View style={css.Two}>
      {field(a)}
      <View style={css.Gap} />
      {field(b)}
    </View>
  )

  return (
    <Layout
      backLabel={intl`Phonebook`}
      menu='contact'
      segment={[]}
      navRight={{ label: intl`Save`, onPress: save, off: !typed }}
      noTopRule
      // design ai-card-denied: its banner sits 8 higher than the scan button
      noBottomGap={denied && card !== 'filled' && card !== 'reading'}
      onBack={onBack}
      title={intl`New entry`}
    >
      <View style={css.Form}>
        {card === 'reading' ? (
          <View style={css.Progress}>
            <View style={css.Fill} />
            <RnIcon
              path={mdiSpark}
              size={16}
              color={css.ScanText.color}
              style={css.ProgressIcon}
            />
            <RnText style={css.ProgressText}>{intl`Reading the card…`}</RnText>
          </View>
        ) : card === 'filled' ? (
          <View style={css.Card}>
            <View style={css.Hd}>
              <RnIcon
                path={mdiSpark}
                size={20}
                color={css.ScanText.color}
                style={css.HdIcon}
              />
              <RnText subTitle style={css.HdText}>
                {intl`Filled from the card. Check before saving.`}
              </RnText>
            </View>
            <View style={css.Priv}>
              <RnIcon
                path={mdiLock}
                size={14}
                color={css.PrivText.color}
                style={css.PrivIcon}
              />
              <RnText style={css.PrivText}>
                {intl`Read on this phone · photo not kept`}
              </RnText>
            </View>
          </View>
        ) : denied ? (
          <CardDenied onPhoto={onPhoto} />
        ) : (
          ctx.ai.canReadCard() &&
          (card === 'failed' ? (
            <CardFailed onRetry={() => setScan(true)} />
          ) : (
            <RnTouchableOpacity onPress={() => setScan(true)} style={css.Scan}>
              <RnIcon
                path={mdiCamera}
                size={20}
                color={css.ScanText.color}
                style={css.ScanIcon}
              />
              <RnText style={css.ScanText}>{intl`Scan a business card`}</RnText>
            </RnTouchableOpacity>
          ))
        )}
        {two('last', 'first')}
        {field('company')}
        {field('title')}
        {two('work', 'mobile')}
        {field('email')}
      </View>
      {scan && (
        <CardScan
          onCancel={() => setScan(false)}
          onPhoto={onPhoto}
          onDenied={() => {
            setScan(false)
            setDenied(true)
          }}
        />
      )}
    </Layout>
  )
})
