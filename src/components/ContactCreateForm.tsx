import { cloneDeep } from 'lodash'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useState } from 'react'
import type { KeyboardTypeOptions } from 'react-native'
import { PixelRatio, StyleSheet, View } from 'react-native'

import { mdiAlert, mdiLock, mdiPlus } from '#/assets/icons'
import { Layout } from '#/components/Layout'
import { PhonebookAutoComplete } from '#/components/PhonebookAutoComplete'
import { RnIcon, RnText, RnTextInput } from '#/components/Rn'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { isAndroid } from '#/config'
import type { ItemPBForm, Phonebook } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { themed } from '#/stores/themeStore'
import { addBackCloser } from '#/utils/backCloser'
import { inputDrop } from '#/utils/inputDrop'
import { jsonStable } from '#/utils/jsonStable'
import { pbOnForm, pbSortFields } from '#/utils/pbFieldOrder'
import { pbName } from '#/utils/pbName'
import { toBooleanFalsy } from '#/utils/string'
import { useStore } from '#/utils/useStore'

const genEmptyPhonebook = (lang: string) => {
  const emptyObj = {}
  ctx.contact
    .getManageItems(lang)
    ?.filter(pbOnForm)
    .forEach(u => {
      Object.assign(emptyObj, { [u.name]: '' })
    })
  return emptyObj
}
// the New entry look: the name is the title, each field a filled box with its name
//   small above the value (inside when empty), two short fields share a line
const getCss = themed(t =>
  StyleSheet.create({
    Form: { paddingHorizontal: 16, paddingBottom: 24 },
    // design .help.pad: 1rem in, the Header's 8 px is the gap over it
    Help: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 16,
    },
    HelpIcon: { flexGrow: 0 },
    HelpText: { color: t.text3, fontSize: 12, lineHeight: 18 },
    Anchor: { zIndex: 1 },
    Two: { flexDirection: 'row', gap: 8 },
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
    // board contacts-pb-edit: 12 px from the title to the first field, the
    // Header's own 8 px is most of it
    FieldFirst: { marginTop: 4 },
    FieldIn: {
      backgroundColor: t.bg,
      borderWidth: 1,
      borderColor: t.action,
      paddingHorizontal: 11,
      paddingVertical: 7,
    },
    // board contacts-pb-book-required: red edge + red line under the field
    FieldBad: {
      borderWidth: 1,
      borderColor: t.missed,
      paddingHorizontal: 11,
      paddingVertical: 7,
    },
    Err: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      marginHorizontal: 12,
    },
    ErrIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 14, width: 14 },
    ErrText: { flex: 1, marginLeft: 4, color: t.missed, fontSize: 12 },
    FieldLocked: { paddingRight: 40 },
    Lock: { position: 'absolute', right: 12, top: 0, bottom: 0 },
    // 2.5: the box is 57.2 high, as the design's (RnText draws this line 16.7 high)
    Label: { color: t.text3, fontSize: 12, lineHeight: 17, marginBottom: 2.5 },
    Input: {
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      padding: 0,
      // A69: the Samsung's own line in a filled input made the box 58.7 high where
      // the board has 57; a set height keeps the board's 22
      ...(isAndroid
        ? {
            height: 22 * PixelRatio.getFontScale(),
            lineHeight: undefined,
            // in that height Android draws the words 4/3 pt above the board's
            transform: [{ translateY: 4 / 3 }],
          }
        : null),
      ...inputDrop,
    },
    Value: { color: t.text2, fontSize: 16, lineHeight: 22 },
    Add: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
      minHeight: 48,
      marginTop: 4,
    },
    AddIcon: { flexGrow: 0 },
    AddText: { color: t.action, fontSize: 16, fontWeight: '600' },
  }),
)
const pairs: { [left: string]: string } = {
  $lastname: '$firstname',
  '姓（フリガナ）': '名（フリガナ）',
  $company: '$title',
  $tel_work: '$tel_mobile',
}

export const ContactsCreateForm: FC<{
  updatingPhonebook?: Phonebook
  phonebook?: string
  onBack: Function
  onSave: Function
  title: string
}> = observer(props => {
  const phonebookField = {
    id: 'phonebook',
    name: 'phonebook',
    label: intl`Phonebook`,
    rule: 'required',
    isFocus: false,
    maxLength: 100,
  }
  const c = ctx.auth.pbxConfig
  const lang = props.updatingPhonebook?.info?.$lang || ctx.intl.locale
  // labels follow the app language, the saved $lang only stays as data
  const labelLang = ctx.intl.locale
  const disabled =
    props.updatingPhonebook?.shared ||
    toBooleanFalsy(c?.['webphone.phonebook.personal.editable'])
  const defaultObj = {
    phonebook: props.updatingPhonebook?.phonebook || '',
    $lang: lang,
    ...genEmptyPhonebook(lang),
    ...cloneDeep(props.updatingPhonebook?.info),
  }

  const furiganaLabels = (): { [k: string]: string } => ({
    '姓（フリガナ）': intl`Last name (furigana)`,
    '名（フリガナ）': intl`First name (furigana)`,
  })

  // don't show field: $lang
  const getFields = () => {
    if (props.updatingPhonebook) {
      const fields = pbSortFields(Object.keys(defaultObj), k => k)?.map(key => {
        if (key === 'phonebook') {
          return phonebookField
        }
        const item = ctx.contact
          .getManageItems(labelLang)
          .find(_ => _.id === key)
        if (item) {
          return item
        }
        return {
          id: key,
          name: key,
          // the ja phonebook saves the furigana fields with their Japanese name as key
          label: furiganaLabels()[key] || key,
          keyboardType: 'default',
          maxLength: 50,
        }
      })

      return (
        fields
          ?.filter(_ => _.label !== '$lang' || _.id !== '$lang')
          ?.filter(_ => _.id !== 'get')
          ?.map(i => ({ ...i, disabled })) || ([] as ItemPBForm[])
      )
    } else {
      const items = pbSortFields(
        ctx.contact.getManageItems(labelLang)?.filter(pbOnForm),
        i => i.id,
      )
      return (
        ([phonebookField, ...items]?.filter(
          _ => _.label !== '$lang' || _.id !== '$lang',
        ) as ItemPBForm[]) || []
      )
    }
  }
  const m = () => ({
    observable: {
      phonebook: { ...defaultObj },
      fields: getFields() as ItemPBForm[],
    },
    hasUnsavedChanges: () => jsonStable($.phonebook) !== jsonStable(defaultObj),
    onBackBtnPress: () => {
      if (!$.hasUnsavedChanges()) {
        props.onBack()
        return
      }
      RnAlert.prompt({
        title: intl`Discard changes?`,
        message: intl`Your changes to this entry will be lost.`,
        onConfirm: props.onBack,
        confirmText: intl`Discard`,
        danger: true,
      })
    },

    onValidSubmit: () => {
      props.onSave($.phonebook, $.hasUnsavedChanges())
    },
  })
  type M0 = ReturnType<typeof m>
  type M = Omit<M0, 'observable'> & M0['observable']
  const $ = useStore(m) as any as M
  // Android Back asks 'Discard changes?' like the back arrow (the page is on the stack: Back popped it)
  const dirty = $.hasUnsavedChanges()
  useEffect(
    () => (dirty ? addBackCloser($.onBackBtnPress) : undefined),
    [$, dirty],
  )
  const css = getCss()
  const t = ctx.theme.t
  const [focus, setFocus] = useState('')
  // the box with the cursor; `focus` stays after a blur, for the phonebook suggestions
  const [lit, setLit] = useState('')

  const onSelectItem = (value: string) => {
    value.replace('$', '') // prevent key on manage.item in phonebook.js
    ctx.contact.dismissPicker()
    const isExistField = $.fields.some(_ => _.label === value || _.id === value)
    if (isExistField) {
      return
    }
    const itemExist = ctx.contact
      .getManageItems(labelLang)
      .find(_ => _.label === value || _.id === value)
    if (itemExist) {
      $.fields.push(itemExist)
      $.phonebook = { ...$.phonebook, [itemExist.id]: '' }
      return
    }
    const newField = {
      label: value,
      name: value,
      id: value,
      keyboardType: 'default',
      maxLength: 50,
    }
    $.fields.push(newField)
    $.phonebook = { ...$.phonebook, [newField.id]: '' }
  }
  const openPicker = () => {
    ctx.contact.openPicker({
      onSelect: onSelectItem,
      listOption: ctx.contact
        .getManageItems(labelLang)
        .filter(i => !pbOnForm(i)),
      // board contacts-pb-field-exists: Add is off and a line says why
      onForm: (typed: string) => {
        const k = typed.toLowerCase()
        return $.fields.find(
          f => f.label?.toLowerCase() === k || f.id?.toLowerCase() === k,
        )?.label
      },
    })
  }
  // board contacts-pb-unnamed: the library falls back to the number: no name
  const previewName = pbName(
    ctx.contact
      .getManagerContact($.phonebook?.$lang)
      ?.toDisplayName($.phonebook),
    $.phonebook,
  )

  // board contacts-pb-book-required: a changed entry with no phonebook name says why
  // Save is off
  const bookMissing =
    !disabled && $.hasUnsavedChanges() && !($.phonebook.phonebook || '').trim()
  const setValue = (id: string, value: string) => {
    $.phonebook = { ...$.phonebook, [id]: value }
  }
  const field = (f: ItemPBForm) => {
    const value = $.phonebook[f.name] || ''
    if (disabled) {
      return !value ? null : (
        <View key={f.name} style={[css.Field, css.FieldLocked]}>
          <RnText style={css.Label}>{f.label}</RnText>
          <RnText style={css.Value}>{value}</RnText>
          <RnIcon path={mdiLock} color={t.text3} size={18} style={css.Lock} />
        </View>
      )
    }
    return (
      <View
        key={f.name}
        style={[
          css.Field,
          f.name === 'phonebook' && css.FieldFirst,
          lit === f.name && css.FieldIn,
          f.name === 'phonebook' && bookMissing && css.FieldBad,
        ]}
      >
        {!!value && <RnText style={css.Label}>{f.label}</RnText>}
        <RnTextInput
          keyboardType={
            (f as { keyboardType?: KeyboardTypeOptions }).keyboardType
          }
          maxLength={f.maxLength}
          onChangeText={(v: string) => setValue(f.name, v)}
          onBlur={() => setLit(n => (n === f.name ? '' : n))}
          onFocus={() => {
            setFocus(f.name)
            setLit(f.name)
          }}
          placeholder={f.label}
          placeholderTextColor={css.Label.color}
          style={css.Input}
          value={value}
        />
      </View>
    )
  }
  const rows: ItemPBForm[][] = []
  $.fields.forEach((f, i) => {
    const prev = $.fields[i - 1]
    if (
      prev &&
      pairs[prev.name] === f.name &&
      rows[rows.length - 1][0] === prev
    ) {
      rows[rows.length - 1].push(f)
    } else {
      rows.push([f])
    }
  })

  return (
    <Layout
      backLabel={intl`Phonebook`}
      menu='contact'
      segment={[]}
      navRight={
        disabled
          ? undefined
          : {
              label: intl`Save`,
              onPress: $.onValidSubmit,
              off:
                !$.hasUnsavedChanges() || !($.phonebook.phonebook || '').trim(),
            }
      }
      noTopRule
      onBack={$.onBackBtnPress}
      title={previewName || intl`No name`}
      titleMuted={!previewName}
    >
      <View style={css.Form}>
        {disabled && (
          <View style={css.Help}>
            <RnIcon
              path={mdiLock}
              color={t.text3}
              size={14}
              style={css.HelpIcon}
            />
            <RnText style={css.HelpText}>
              {props.updatingPhonebook?.shared
                ? intl`Shared entries are read only.`
                : // board contacts-pb-shared: the PBX turned off personal edits
                  intl`Your administrator turned off phonebook edits.`}
            </RnText>
          </View>
        )}
        {rows.map(r =>
          r[0].name === 'phonebook' ? (
            <View key='phonebook' style={css.Anchor}>
              {field(r[0])}
              {bookMissing && (
                <View style={css.Err}>
                  <RnIcon
                    path={mdiAlert}
                    size={14}
                    color={css.ErrText.color}
                    style={css.ErrIcon}
                  />
                  <RnText style={css.ErrText}>
                    {intl`Enter a phonebook name to save this entry.`}
                  </RnText>
                </View>
              )}
              {!disabled && focus === 'phonebook' && (
                <PhonebookAutoComplete
                  value={$.phonebook.phonebook}
                  onPressItem={item => setValue('phonebook', item.phonebook)}
                />
              )}
            </View>
          ) : r.length === 2 ? (
            <View key={r[0].name} style={css.Two}>
              {r.map(field)}
            </View>
          ) : (
            field(r[0])
          ),
        )}
        {!disabled && (
          <RnTouchableOpacity style={css.Add} onPress={openPicker}>
            <RnIcon
              path={mdiPlus}
              color={t.action}
              size={20}
              style={css.AddIcon}
            />
            <RnText style={css.AddText}>{intl`Add field`}</RnText>
          </RnTouchableOpacity>
        )}
      </View>
    </Layout>
  )
})
