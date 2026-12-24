import RnAsyncStorage from '@react-native-async-storage/async-storage'
import { action, observable } from 'mobx'

import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnPicker } from '#/stores/RnPicker'
import { fontState } from '#/utils/largeFont'
import { fontLevel } from '#/utils/largeFontRules'

export type ThemeTokens = {
  font?: string
  fontHead?: string
  // the phone font name: bundled on iOS (Images.xcassets) and on Android
  // (res/font, registered in MainApplication.kt under this same name)
  fontIos?: string
  fontHeadIos?: string
  // Android has no Hiragino Mincho: its system serif is the nearest match
  fontHeadAndroid?: string
  // the iOS font has no 600 (only 400/500/700): 600 is drawn as 700, like the web
  fontIosNo600?: boolean
  bg: string
  surface: string
  cardBg: string
  text: string
  text2: string
  text3: string
  line: string
  lineStrong: string
  accent: string
  action: string
  accentWeak: string
  onAccent: string
  missed: string
  warn: string
  radius: number
  radiusLg: number
  btnRadius: number
  dividerStyle: 'solid' | 'dashed' | 'dotted'
  tabBg: string
  tabFloating: boolean
  tabMark: boolean
  dayRule?: boolean
  // paper dots on the page background (Wa Modern)
  bgDots?: boolean
  topRule?: boolean
  // design .card ring (Wa Modern: box-shadow 0 0 0 1px var(--line))
  cardRing?: boolean
}

export const themes: { [k: string]: ThemeTokens } = {
  'brekeke-jp': {
    font: "'Noto Sans JP', 'Hiragino Sans', sans-serif",
    // the design's font for Latin letters (bundled, Latin only; Japanese falls back to Hiragino Sans)
    fontIos: 'Noto Sans JP',
    fontIosNo600: true,
    // Noto Sans JP: ascent 1.160 + descent 0.288 em
    bg: 'hsl(0, 0%, 100%)',
    surface: 'hsl(200, 20%, 96%)',
    cardBg: 'hsl(200, 20%, 97%)',
    text: 'hsl(210, 15%, 14%)',
    text2: 'hsl(210, 10%, 36%)',
    text3: 'hsl(210, 8%, 50%)',
    line: 'hsl(200, 15%, 92%)',
    lineStrong: 'hsl(200, 12%, 82%)',
    accent: 'hsl(191, 68%, 37%)',
    action: 'hsl(191, 68%, 34%)',
    accentWeak: 'hsl(191, 55%, 92%)',
    onAccent: '#fff',
    missed: 'hsl(0, 72%, 50%)',
    warn: 'hsl(36, 92%, 46%)',
    radius: 8,
    radiusLg: 12,
    btnRadius: 8,
    dividerStyle: 'solid',
    tabBg: 'hsl(0, 0%, 100%)',
    tabFloating: false,
    tabMark: false,
    topRule: true,
  },
  'kawaii-soft': {
    font: "'M PLUS Rounded 1c', 'Hiragino Maru Gothic ProN', sans-serif",
    // bundled (src/assets/fonts): Hiragino Maru Gothic ProN has no bold, so names lost their weight
    fontIos: 'Rounded Mplus 1c',
    fontIosNo600: true,
    bg: 'hsl(30, 60%, 98%)',
    surface: 'hsl(340, 60%, 95%)',
    cardBg: 'hsl(200, 70%, 95%)',
    text: 'hsl(330, 20%, 22%)',
    text2: 'hsl(330, 10%, 40%)',
    text3: 'hsl(330, 8%, 52%)',
    line: 'hsl(340, 40%, 92%)',
    lineStrong: 'hsl(340, 30%, 84%)',
    accent: 'hsl(340, 62%, 54%)',
    action: 'hsl(340, 58%, 50%)',
    accentWeak: 'hsl(340, 80%, 92%)',
    onAccent: '#fff',
    missed: 'hsl(4, 78%, 56%)',
    warn: 'hsl(36, 92%, 50%)',
    radius: 16,
    radiusLg: 24,
    btnRadius: 999,
    dividerStyle: 'dashed',
    tabBg: '#fff',
    tabFloating: true,
    tabMark: false,
  },
  'wa-modern': {
    font: "'Zen Kaku Gothic New', 'Hiragino Sans', 'Yu Gothic', sans-serif",
    fontHead: "'Shippori Mincho', 'Hiragino Mincho ProN', 'Yu Mincho', serif",
    // bundled (src/assets/fonts): Hiragino Sans is wider and heavier, so long
    // names were cut much earlier than in the design
    fontIos: 'Zen Kaku Gothic New',
    fontIosNo600: true,
    fontHeadIos: 'Hiragino Mincho ProN',
    fontHeadAndroid: 'serif',
    bg: 'hsl(42, 33%, 95%)',
    surface: 'hsl(40, 24%, 89%)',
    cardBg: 'hsl(40, 30%, 98%)',
    text: 'hsl(222, 45%, 20%)',
    text2: 'hsl(222, 22%, 36%)',
    text3: 'hsl(222, 12%, 48%)',
    line: 'hsl(40, 16%, 84%)',
    lineStrong: 'hsl(40, 14%, 74%)',
    accent: 'hsl(8, 72%, 46%)',
    action: 'hsl(222, 45%, 30%)',
    accentWeak: 'hsl(8, 60%, 90%)',
    onAccent: '#fff',
    missed: 'hsl(8, 72%, 46%)',
    warn: 'hsl(38, 85%, 40%)',
    radius: 4,
    radiusLg: 4,
    btnRadius: 2,
    dividerStyle: 'solid',
    tabBg: 'hsl(42, 33%, 95%)',
    tabFloating: false,
    tabMark: true,
    dayRule: true,
    bgDots: true,
    cardRing: true,
  },
}

export const themeOptions = [
  { key: 'brekeke-jp', label: 'Brekeke' },
  { key: 'kawaii-soft', label: 'Kawaii Soft' },
  { key: 'wa-modern', label: 'Wa Modern' },
]

const defaultTheme = 'brekeke-jp'

export class ThemeStore {
  @observable accessor name = defaultTheme
  get t() {
    return themes[this.name] || themes[defaultTheme]
  }
  getThemeLabel = () => themeOptions.find(o => o.key === this.name)?.label

  constructor() {
    RnAsyncStorage.getItem('theme').then(
      action((n: string | null) => {
        if (n && themes[n]) {
          this.name = n
        }
      }),
    )
  }

  setTheme = action((n: string) => {
    if (!themes[n]) {
      return
    }
    this.name = n
    RnAsyncStorage.setItem('theme', n)
  })
  selectTheme = () => {
    RnPicker.open({
      title: intl`App style`,
      segmented: true,
      options: themeOptions,
      selectedKey: this.name,
      onSelect: this.setTheme,
    })
  }
}

const cache: { [k: string]: unknown } = {}
export const themed =
  <T>(fn: (t: ThemeTokens) => T) =>
  (): T => {
    // styles that grow with the phone's large font are built per font level
    const k = ctx.theme.name + fontLevel(fontState.scale)
    const c = cache as { [k: string]: Map<unknown, T> }
    c[k] = c[k] || new Map()
    if (!c[k].has(fn)) {
      c[k].set(fn, fn(ctx.theme.t))
    }
    return c[k].get(fn) as T
  }

ctx.theme = new ThemeStore()
