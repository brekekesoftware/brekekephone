import { pickBy } from 'lodash'
import { observer } from 'mobx-react'
import type { FC, ReactNode } from 'react'
import { forwardRef } from 'react'
import type { TextProps } from 'react-native'
import { Animated, PixelRatio, StyleSheet, Text } from 'react-native'

import { v } from '#/components/variables'
import { isAndroid, isIos, isWeb } from '#/config'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { boardLine, iosBoardShift } from '#/utils/boardLine'
import { jaPhraseWrap, noOrphan } from '#/utils/jaPhraseWrap'

const css = StyleSheet.create({
  bold700: { fontWeight: '700' },
  RnText: {
    position: 'relative',
    fontSize: v.fontSize,
    lineHeight: v.lineHeight,
    fontWeight: v.fontWeight,
    fontFamily: v.fontFamily,
    color: v.color,
    // RN 0.87 gives every Text overflow 'hidden', and Android then cuts what
    // falls outside the line box: with the design fonts that is the bottom of
    // g p y in any line under about 1.35 x the font size (titles 30/36), and
    // the top of accented capitals. The iPhone cuts it too since its short lines
    // are centred (A68: the g of the title Settings).
    ...(isAndroid ? { overflow: 'visible' as const } : null),
    ...(isIos ? { overflow: 'visible' as const } : null),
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
  const font = isWeb ? t.font : t.fontIos
  const fontHead =
    (isWeb ? t.fontHead : isIos ? t.fontHeadIos : t.fontHeadAndroid) || font
  return {
    body: font ? { fontFamily: font } : null,
    head: fontHead ? { fontFamily: fontHead } : null,
  }
})

// a bundled font has 400/500/700 only (M PLUS Rounded 1c): the browser and the
// design draw 600 as 700, iOS drew it thinner; take 700 there too.
// Android's bundled families (res/font) have 400/500/700 only: 600 is 700 there too
const semiAsBold = (style: any) =>
  (isAndroid || (isIos && ctx.theme.t.fontIosNo600)) &&
  StyleSheet.flatten(style)?.fontWeight === '600'
    ? css.bold700
    : null

const phraseWrap = (c: ReactNode): ReactNode =>
  typeof c === 'string'
    ? noOrphan(c)
    : Array.isArray(c)
      ? c.map(x => (typeof x === 'string' ? jaPhraseWrap(x) : x))
      : c

// the board's line height and, on the iPhone, its baseline. A text placed by its
// own top or bottom is left where its caller put it.
const boardText = (styles: any[]): any[] => {
  const own: any = StyleSheet.flatten(styles) || {}
  const line = boardLine(own, v.fontSize, isWeb ? undefined : PixelRatio.get())
  const top =
    isIos && own.top === undefined && own.bottom === undefined
      ? iosBoardShift(
          own.fontSize ?? v.fontSize,
          line?.lineHeight ?? own.lineHeight ?? v.lineHeight,
        )
      : 0
  return [line, top ? { top } : null]
}

// the styles the boolean props ask for, the size props first so the others win
const propStyles = (props: object): any[] =>
  Object.keys(props)
    .sort(k => (k === 'title' || k === 'subTitle' || k === 'small' ? -1 : 1))
    .map(k => props[k as keyof typeof props] && css[k as keyof typeof css])

const wrap = (Component: any) =>
  forwardRef(
    (
      {
        singleLine,
        orphanOk,
        style,
        children,
        ...props
      }: TextProps & {
        singleLine: boolean
        orphanOk?: boolean
      },
      ref,
    ) => (
      <Component
        numberOfLines={singleLine ? 1 : 999}
        ref={ref}
        {...pickBy(props, (p, k) => !(k in css))}
        // the browser and the design fill each line in turn; Android's default
        // evens the lines out and wrapped a line one word early
        textBreakStrategy='simple'
        // one line never wraps; a long-pressed copy must stay clean
        children={
          singleLine || props.numberOfLines === 1 || props.selectable
            ? children
            : // the design's small line in a row may end with one word
              orphanOk && typeof children === 'string'
              ? jaPhraseWrap(children)
              : phraseWrap(children)
        }
        style={[
          css.RnText,
          (props as TRnTextProps).title || (props as TRnTextProps).subTitle
            ? getFontCss().head
            : getFontCss().body,
          ...propStyles(props),
          style,
          ...boardText([...propStyles(props), style]),
          semiAsBold(style),
        ]}
      />
    ),
  )

export type TRnTextProps = TextProps &
  Partial<{
    singleLine: boolean
    orphanOk: boolean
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
