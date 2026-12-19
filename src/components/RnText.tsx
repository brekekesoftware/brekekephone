import { pickBy } from 'lodash'
import { observer } from 'mobx-react'
import type { FC, ReactNode } from 'react'
import { forwardRef } from 'react'
import type { TextProps } from 'react-native'
import { Animated, Platform, StyleSheet, Text } from 'react-native'

import { v } from '#/components/variables'
import { isAndroid, isIos, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { jaPhraseWrap, noOrphan } from '#/utils/jaPhraseWrap'

const css = StyleSheet.create({
  bold700: { fontWeight: '700' },
  secMedium: { fontFamily: 'sec-medium', fontWeight: 'normal' },
  RnText: {
    position: 'relative',
    fontSize: v.fontSize,
    lineHeight: v.lineHeight,
    fontWeight: v.fontWeight,
    fontFamily: v.fontFamily,
    color: v.color,
  },
  title: {
    fontSize: v.fontSizeTitle,
    lineHeight: v.lineHeightTitle,
    fontWeight: 'bold',
  },
  subTitle: {
    fontSize: v.fontSizeSubTitle,
    lineHeight: v.lineHeightSubTitle,
    fontWeight: 'bold',
  },
  small: {
    fontSize: v.fontSizeSmall,
    lineHeight: v.lineHeightSmall,
    fontWeight: 'bold',
  },
  black: {
    color: 'black',
  },
  white: {
    color: 'white',
  },
  primary: {
    color: v.colors.primary,
  },
  warning: {
    color: v.colors.warning,
  },
  danger: {
    color: v.colors.danger,
  },
  normal: {
    fontWeight: 'normal',
  },
  bold: {
    fontWeight: 'bold',
  },
  center: {
    textAlign: 'center',
  },
  right: {
    textAlign: 'right',
  },
  padding: {
    paddingHorizontal: 10,
  },
})

export const getFontCss = themed(t => {
  const font = isWeb ? t.font : isIos ? t.fontIos : undefined
  const fontHead =
    (isWeb ? t.fontHead : isIos ? t.fontHeadIos : undefined) || font
  return {
    body: font ? { fontFamily: font } : null,
    head: fontHead ? { fontFamily: fontHead } : null,
  }
})

// a bundled font has 400/500/700 only (M PLUS Rounded 1c): the browser and the
// design draw 600 as 700, iOS drew it thinner; take 700 there too.
// Android's system font has no 600 face and drew it as 400: take 700 there too
const semiAsBold = (style: any) =>
  (isAndroid || (isIos && ctx.theme.t.fontIosNo600)) &&
  StyleSheet.flatten(style)?.fontWeight === '600'
    ? css.bold700
    : null

// Samsung One UI: Typeface.DEFAULT (SEC-Regular) has no 500 face, so '500' drew as 400;
// its fonts.xml has the alias 'sec-medium' (SEC-Medium.ttf): use it there only
const isSamsung =
  isAndroid &&
  /samsung/i.test(String((Platform.constants as { Brand?: string })?.Brand))
const samsungMedium = (style: any) =>
  isSamsung && StyleSheet.flatten(style)?.fontWeight === '500'
    ? css.secMedium
    : null

const phraseWrap = (c: ReactNode): ReactNode =>
  typeof c === 'string'
    ? noOrphan(c)
    : Array.isArray(c)
      ? c.map(x => (typeof x === 'string' ? jaPhraseWrap(x) : x))
      : c

const wrap = (Component: any) =>
  forwardRef(
    (
      {
        singleLine,
        style,
        children,
        ...props
      }: TextProps & {
        singleLine: boolean
      },
      ref,
    ) => (
      <Component
        numberOfLines={singleLine ? 1 : 999}
        ref={ref}
        {...pickBy(props, (p, k) => !(k in css))}
        // one line never wraps; a long-pressed copy must stay clean
        children={
          singleLine || props.numberOfLines === 1 || props.selectable
            ? children
            : phraseWrap(children)
        }
        style={[
          css.RnText,
          (props as TRnTextProps).title || (props as TRnTextProps).subTitle
            ? getFontCss().head
            : getFontCss().body,
          ...Object.keys(props)
            .sort(k =>
              k === 'title' || k === 'subTitle' || k === 'small' ? -1 : 1,
            )
            .map(
              k => props[k as keyof typeof props] && css[k as keyof typeof css],
            ),
          style,
          semiAsBold(style),
          samsungMedium(style),
        ]}
      />
    ),
  )

export type TRnTextProps = TextProps &
  Partial<{
    singleLine: boolean
    title: boolean
    subTitle: boolean
    small: boolean
    black: boolean
    white: boolean
    primary: boolean
    warning: boolean
    danger: boolean
    normal: boolean
    bold: boolean
    center: boolean
    right: boolean
    padding: boolean
  }>
export type TRnText = FC<TRnTextProps>

export const RnText = observer(wrap(Text)) as TRnText
export const AnimatedText = observer(wrap(Animated.Text)) as TRnText
