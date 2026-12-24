import { lowerFirst } from 'lodash'
import { observer } from 'mobx-react'
import type { ComponentType, FC, ReactNode } from 'react'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewProps,
  StyleProp,
  ViewStyle,
} from 'react-native'
import {
  Animated,
  FlatList,
  Platform,
  ScrollView,
  SectionList,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'

import { Footer } from '#/components/Footer'
import { useTabBarBottom } from '#/components/FooterNavigation'
import { Header, segmentHintHeight } from '#/components/Header'
import type { HeaderDropdownItem } from '#/components/HeaderDropdown'
import type { SegmentItem } from '#/components/HeaderNavigation'
import { isNavigationShown } from '#/components/HeaderNavigation'
import type { HeaderSearchProps } from '#/components/HeaderSearch'
import { headerSearchHeight, searchRowGap } from '#/components/HeaderSearch'
import {
  headerTitleCompactHeight,
  headerTitleHeight,
} from '#/components/HeaderTitle'
import { ThemeTexture } from '#/components/ThemeTexture'
import { Toast } from '#/components/Toast'
import { v } from '#/components/variables'
import { isAndroid, isIos } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnKeyboard } from '#/stores/RnKeyboard'
import { RnLoading } from '#/stores/RnLoading'
import { themed } from '#/stores/themeStore'
import { addPageBack } from '#/utils/backCloser'
import { getConnectionStatus } from '#/utils/getConnectionStatus'
import { isLarge } from '#/utils/largeFont'

// BUG-1220: Android 15+ (API 35+) doesn't shrink window for IME — ScrollView
// thinks content fits screen and refuses to scroll under keyboard. Add bottom
// padding equal to keyboard height so content becomes scrollable past the IME.
const shouldApplyKbPadding = isAndroid && Number(Platform.Version) >= 35

const DEFAULT_TOAST_MESSAGE = 'new message'

// a noScroll page's own list takes over the page ScrollView's header shrink and keyboard space
const LayoutListContext = createContext<ScrollViewProps>({})
const inLayoutScroll =
  <P extends object>(List: ComponentType<P>, own?: object) =>
  (p: P) => <List {...useContext(LayoutListContext)} {...own} {...p} />
// for a noScroll page's content that is not a list (an empty state)
export const LayoutScrollView = ({
  contentContainerStyle,
  ...p
}: ScrollViewProps) => {
  const list = useContext(LayoutListContext)
  return (
    <ScrollView
      {...list}
      {...p}
      contentContainerStyle={[
        contentContainerStyle,
        list.contentContainerStyle,
      ]}
    />
  )
}
export const LayoutFlatList = inLayoutScroll(
  FlatList as ComponentType<object>,
) as unknown as typeof FlatList
// iOS sticks section titles by default: their see-through top margin shows the rows under them
export const LayoutSectionList = inLayoutScroll(
  SectionList as ComponentType<object>,
  { stickySectionHeadersEnabled: false },
) as unknown as typeof SectionList

const css = StyleSheet.create({
  Clip: { overflow: 'hidden' },
  FullScreen: {
    width: '100%',
    height: '100%',
  },
  Layout: {
    flex: 1,
    height: '100%',
    backgroundColor: 'white',
  },
  Layout__transparent: {
    backgroundColor: 'transparent',
  },
  Scroller: {
    flexGrow: 1,
  },
  FooterSpaceInsideScroller: {
    height: 15,
  },
  FooterSpaceFullContent: {
    height: 0,
  },
  LoadMore: {
    alignSelf: 'center',
    paddingBottom: 15,
    fontSize: v.fontSizeSmall,
    paddingHorizontal: 10,
  },
  LoadMore__btn: {
    color: v.colors.primary,
  },
  LoadMore__finished: {
    color: v.colors.warning,
  },
})

const getThemeCss = themed(t =>
  StyleSheet.create({ Layout: { backgroundColor: t.bg } }),
)

export const Layout: FC<
  Partial<{
    compact: boolean
    containerOnContentSizeChange: Function
    containerOnScroll: Function
    containerRef: Function
    description: string
    dropdown: HeaderDropdownItem[]
    dropdownTitle: string
    fabOnBack(): void
    fabOnNext(): void
    fabOnNextText: string
    fabRender(): void
    menu: string
    noScroll: boolean
    noBanner: boolean
    // the page has its own way to try again (sign-in form): no Retry in the banner
    bannerNoRetry: boolean
    // the form below belongs to the title (sign-in form): no rule under the header
    noTopRule: boolean
    // a text button at the right end of the back row (design .nav .save)
    navRight: {
      label: string
      onPress(): void
      off?: boolean
      danger?: boolean
    }
    // icon buttons at the right end of the back row, passed to the header
    navIcons: { path: string; label: string; onPress(): void }[]
    onBack(): void
    backLabel: string
    backPlain: boolean
    onReload(): void
    host: string
    onCreate(): void
    search: HeaderSearchProps
    segment: SegmentItem[]
    // a square button at the right of the tabs, passed to the header
    segmentAction: { icon: string; label: string; onPress(): void }
    segmentHint: string
    subMenu: string
    title: string
    // grey title for a stand-in like 'No name' (board contacts-pb-unnamed)
    titleMuted: boolean
    noTitle: boolean
    // the back row floats over the page top (call screen: the design has no bar there)
    backOverlay: boolean
    // no 8 px under the Back row (video call), passed to the header
    noBottomGap: boolean
    // back and icon colour over a dark page (video call), passed to the header
    navColor: string
    // extra room under the title, passed to the header
    topPad: number
    // a fixed-height row under the tabs, in the page top (Contacts: My status)
    below: { node: ReactNode; height: number }
    // chat: photo and name in the back row, passed to the header
    peer: { name: string; avatar?: string; group?: boolean; icon?: string }
    // height of what fabRender draws (chat: hints row + compose), default 40
    fabHeight: number
    // a chat thread has its own 12 px under the last message (design .bubs)
    noEndSpace: boolean
    transparent: boolean
    isTab: boolean
    isShowToastMessage: boolean
    incomingMessage: string
    children: ReactNode
    style?: StyleProp<ViewStyle>
    isFullContent?: boolean
    iconRights?: string[]
    iconRightColors?: string[]
    iconRightFuncs?: Function[]
  }>
> = observer(originalProps => {
  const [headerOverflow, setHeaderOverflow] = useState(false)
  const [bannerHeight, setBannerHeight] = useState(0)
  // board app-long-title: the big title's 2nd line
  const [titleExtra, setTitleExtra] = useState(0)
  // large font: the header's rows grow with their text, so its height is
  // measured, not added up (full: before the list scrolled it compact)
  const [drawn, setDrawn] = useState({ full: 0, now: 0 })
  const [pinned, setPinned] = useState(0)
  const shift = useRef(new Animated.Value(0)).current
  const windowHeight = useWindowDimensions().height
  const tabBar = useTabBarBottom()
  const conn = getConnectionStatus()
  // boards app-lpc-ask-busy / app-account-save-busy: while the server saves one quiet line
  // with a small spinner under the title; the page still works (a connection message wins);
  // the LPC words only after Turn on in the fallback-connection sheet
  const saving = !conn.message && RnLoading.count > 0
  const connection: ReturnType<typeof getConnectionStatus> = saving
    ? {
        ...conn,
        message: RnLoading.lpcOn
          ? intl`Turning on the fallback connection…`
          : intl`Saving…`,
        isFailure: false,
        isOffline: false,
        isRejected: false,
        isRetrying: false,
        serviceConnectingOrFailure: '',
        onPress: undefined,
      }
    : conn
  const bannerShown =
    !originalProps.noBanner &&
    (saving || (!!connection.signedInId && !!connection.message))

  // Android Back on a root page (Settings sub-pages) does what the back arrow does
  const onBackRef = useRef(originalProps.onBack)
  onBackRef.current = originalProps.onBack
  const hasBack = !!originalProps.onBack
  useEffect(
    () => (hasBack ? addPageBack(() => onBackRef.current?.()) : undefined),
    [hasBack],
  )

  const props = { ...originalProps } // clone so it can be mutated
  if (props.onBack && props.fabOnNext && !props.navRight) {
    const w = props.fabOnNextText || intl`Save`
    props.navRight = {
      label: /^[A-Z]+$/.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w,
      onPress: props.fabOnNext,
    }
    delete props.fabOnNext
  }

  const Container = props.noScroll ? View : ScrollView
  const containerProps = Object.entries(props).reduce(
    (m, [k, vk]) => {
      type K = keyof typeof props
      if (k.startsWith('container')) {
        delete props[k as K]
        k = k.replace('container', '')
        k = lowerFirst(k)
        m[k] = vk as (typeof props)[K]
      }
      return m
    },
    {} as { [k: string]: unknown },
  )

  Object.assign(containerProps, {
    style: [
      css.Layout,
      getThemeCss().Layout,
      // the page colour and its dots sit on the full-screen view behind
      ctx.theme.t.bgDots && css.Layout__transparent,
      props.transparent && css.Layout__transparent,
    ],
  })

  // large font: a header this tall leaves the page no room, so it scrolls away
  const tallHeader = isLarge() && drawn.full > windowHeight * 0.4
  const keyboardPadding = shouldApplyKbPadding &&
    RnKeyboard.isKeyboardShowing && {
      paddingBottom: RnKeyboard.keyboardHeight,
    }
  const scrollProps: ScrollViewProps = {
    keyboardShouldPersistTaps: 'always',
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y
      if (tallHeader) {
        shift.setValue(Math.min(Math.max(y, 0), drawn.full - pinned))
        originalProps.containerOnScroll?.(e)
        return
      }
      // a noScroll list grows 16 px when the header shrinks: growing it back below 60 px
      // flips the header over and over on a list that scrolls only a little
      const newHeaderOverflow =
        headerOverflow && props.noScroll ? y > 0 : y > 60
      if (newHeaderOverflow !== headerOverflow) {
        setHeaderOverflow(newHeaderOverflow)
      }
      originalProps.containerOnScroll?.(e)
    },
    scrollEventThrottle: 16,
    showsVerticalScrollIndicator: false,
  }
  if (!props.noScroll) {
    containerProps.contentContainerStyle = [css.Scroller, keyboardPadding]
    Object.assign(containerProps, scrollProps)
    // iOS: scroll the focused field above the keyboard (on iPhone the Advanced
    // page's park fields stayed under the keyboard and the next taps hit keys);
    // not on a page with a bottom bar (chat compose): App.tsx already lifts it
    // by the keyboard, so the thread got the space twice
    if (isIos && !props.fabRender) {
      containerProps.automaticallyAdjustKeyboardInsets = true
    }
  }
  const navigationShown = isNavigationShown({
    menu: props.menu as string,
    subMenu: props.subMenu as string,
    isTab: props.isTab,
    items: props.segment,
  })
  // an empty top bar (no title, no back: keypad, in-call keypad) takes no room, like the design
  let headerSpace = props.noTitle ? 0 : headerTitleHeight + 8
  if (props.onBack && !props.backOverlay) {
    headerSpace += 44 + (props.noTitle && !props.noBottomGap ? 8 : 0)
  }
  if (bannerShown) {
    headerSpace += bannerHeight
  }
  if (props.search) {
    headerSpace += headerSearchHeight
    if (props.search.action && !props.segmentHint) {
      headerSpace += searchRowGap
    }
  }
  if (navigationShown) {
    headerSpace +=
      (props.search || props.segmentHint || !props.noTitle ? 12 : 0) +
      (props.segmentAction ? headerSearchHeight : 36)
  }
  if (props.segmentHint) {
    headerSpace += segmentHintHeight
  }
  if (props.below) {
    headerSpace += props.below.height
  }
  if (props.topPad) {
    headerSpace += props.topPad
  }
  // company page: the lock + host line under the title (Header css.Host: 8 + 18; compact -6 + 18 + 8)
  if (props.host) {
    headerSpace += props.compact ? 20 : 26
  }
  if (!props.noTitle && (props.compact || (props.noScroll && headerOverflow))) {
    headerSpace -= headerTitleHeight - headerTitleCompactHeight
  } else if (!props.noTitle) {
    headerSpace += titleExtra
  }
  const large = isLarge()
  if (large && drawn.now) {
    headerSpace =
      !props.noTitle && (props.compact || (props.noScroll && headerOverflow))
        ? drawn.now
        : drawn.full || drawn.now
  }
  // a noScroll list starts under the tall header inside its own content, not
  // under a fixed space, so it has the whole page to scroll in
  const insideList = tallHeader && !!props.noScroll
  const listProps: ScrollViewProps = props.noScroll
    ? {
        ...scrollProps,
        contentContainerStyle: insideList
          ? [{ paddingTop: headerSpace - pinned }, keyboardPadding]
          : keyboardPadding || undefined,
      }
    : {}
  // TODO: put more document here
  let footerSpace = 0
  if (props.fabRender) {
    footerSpace += props.fabHeight ?? 40
  } else if (!RnKeyboard.isKeyboardShowing) {
    if (props.menu) {
      // the tab bar alone runs under the home bar (Footer tabBarOnly)
      footerSpace += ctx.theme.t.tabFloating
        ? 76
        : props.fabOnNext
          ? 56
          : tabBar.height - tabBar.reach
    }
    if (props.fabOnNext) {
      footerSpace += 56
    }
  }

  return (
    <View
      style={[
        css.FullScreen,
        ctx.theme.t.bgDots && !props.transparent && getThemeCss().Layout,
        tallHeader && css.Clip,
        props.style,
      ]}
    >
      {!props.transparent && <ThemeTexture />}
      <Container {...containerProps}>
        <View
          style={{
            // a company page starts at the host line divider (board settings-page-error)
            height: insideList
              ? pinned
              : props?.isFullContent && !props.host
                ? Math.max(0, headerSpace - 8)
                : headerSpace,
          }}
        />
        <LayoutListContext.Provider value={listProps}>
          {props.children}
        </LayoutListContext.Provider>
        <View
          style={
            props?.isFullContent || props.noEndSpace
              ? css.FooterSpaceFullContent
              : css.FooterSpaceInsideScroller
          }
        />
      </Container>
      {props.isShowToastMessage && (
        <Toast
          isVisible
          title={props.incomingMessage || DEFAULT_TOAST_MESSAGE}
          containerStyles={{
            marginTop: headerSpace,
            backgroundColor: v.colors.warning,
          }}
        />
      )}
      {!props.isTab && <View style={{ height: footerSpace }} />}
      <Footer {...props} menu={props.menu as string} />
      <Header
        {...props}
        compact={props.compact || headerOverflow}
        connection={bannerShown ? connection : undefined}
        onBannerLayout={e => setBannerHeight(e.nativeEvent.layout.height)}
        onTitleExtra={setTitleExtra}
        shift={tallHeader ? shift : undefined}
        onPinned={large ? setPinned : undefined}
        onHeight={
          large
            ? h =>
                setDrawn(d => {
                  const compact = !!props.compact || headerOverflow
                  const full = compact && !props.compact ? d.full : h
                  return d.now === h && d.full === full ? d : { full, now: h }
                })
            : undefined
        }
      />
    </View>
  )
})
