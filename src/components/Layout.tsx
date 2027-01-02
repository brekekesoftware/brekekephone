import { lowerFirst } from 'lodash'
import { observer } from 'mobx-react'
import type { ComponentType, FC, ReactElement, ReactNode } from 'react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  LayoutChangeEvent,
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
  View,
} from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'

import { ConnectionBanner } from '#/components/ConnectionBanner'
import { Footer } from '#/components/Footer'
import { useTabBarBottom } from '#/components/FooterNavigation'
import {
  hasHeaderTop,
  Header,
  HeaderLower,
  HeaderTop,
  segmentHintHeight,
  splitBottomGap,
} from '#/components/Header'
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
import { isAndroid, isIos, isWeb } from '#/config'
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
// and tells Layout it is there (the header's lower part then scrolls away with it)
// large font: `top` (the header's part under the title) is the list's first row
type ListContext = ScrollViewProps & {
  top?: ReactElement
  register?(): (() => void) | void
}
const LayoutListContext = createContext<ListContext>({})
type ListSlots = {
  ListHeaderComponent?: ReactNode
  ListEmptyComponent?: ReactNode
}
const inLayoutScroll = <P extends object>(
  List: ComponentType<P>,
  own?: object,
) => {
  // the header moves on the native thread with the list
  const AnimatedList = Animated.createAnimatedComponent(
    List as ComponentType<object>,
  ) as unknown as ComponentType<P>
  return (p: P) => {
    const { top, register, ...list } = useContext(LayoutListContext)
    useLayoutEffect(() => register?.(), [register])
    const { ListHeaderComponent: head, ListEmptyComponent: empty } =
      p as ListSlots
    const slots: ListSlots = {}
    if (top) {
      slots.ListHeaderComponent = head ? (
        <>
          {top}
          {head}
        </>
      ) : (
        top
      )
    }
    if (empty) {
      // an empty state has its own scroll view: not a second copy of the page's
      slots.ListEmptyComponent = (
        <LayoutListContext.Provider value={{}}>
          {empty}
        </LayoutListContext.Provider>
      )
    }
    return (
      <AnimatedList {...(list as P)} {...own} {...p} {...(slots as object)} />
    )
  }
}
// for a noScroll page's content that is not a list (an empty state)
export const LayoutScrollView = ({
  contentContainerStyle,
  ...p
}: ScrollViewProps) => {
  const { top, register, ...list } = useContext(LayoutListContext)
  return (
    <ScrollView
      {...list}
      {...p}
      contentContainerStyle={[
        contentContainerStyle,
        list.contentContainerStyle,
      ]}
    >
      {top}
      {p.children}
    </ScrollView>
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

// the app's root leaves out the iPhone's home bar; the Samsung's page ends over its nav bar
const homeInset = isIos ? (initialWindowMetrics?.insets.bottom ?? 0) : 0

const css = StyleSheet.create({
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
  LowerClip: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  Lower: { position: 'absolute', left: 0, right: 0 },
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
    // a noScroll page whose LayoutFlatList / LayoutSectionList stays mounted in
    // every state: at a large font the header's lower part scrolls with it
    topInList: boolean
    // large font: a page whose keys must stay whole has no room over them: the
    // banner goes under its content and the page scrolls to it
    bannerLow: boolean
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
    // no 8 px under the Back row (video call) or the title (a banner first), passed to the header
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
    // the page runs under the iPhone's home bar to the screen edge, with no space kept at its end
    toScreenEdge: boolean
    transparent: boolean
    isTab: boolean
    isShowToastMessage: boolean
    incomingMessage: string
    children: ReactNode
    style?: StyleProp<ViewStyle>
    isFullContent?: boolean
    // iOS VoiceOver's two-finger 'go back' on a page with no back link
    onAccessibilityEscape: () => void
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
  const tabBar = useTabBarBottom()
  // a noScroll page's lists on screen now, and how far the one is scrolled
  const [lists, setLists] = useState(0)
  const scrollY = useRef(new Animated.Value(0)).current
  const listHeight = useRef(0)
  const onScrollRef = useRef<ScrollViewProps['onScroll']>(undefined)
  const onListScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: !isWeb,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) =>
          onScrollRef.current?.(e),
      }),
    [scrollY],
  )
  const toTop = useCallback(() => {
    scrollY.setValue(0)
    setHeaderOverflow(false)
  }, [scrollY])
  const register = useCallback(() => {
    scrollY.setValue(0)
    setLists(n => n + 1)
    return () => {
      setLists(n => n - 1)
      toTop()
    }
  }, [scrollY, toTop])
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
  const bannerLow = isLarge() && !!originalProps.bannerLow && bannerShown
  if (bannerLow) {
    props.noScroll = false
  }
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
      props.toScreenEdge && { marginBottom: -homeInset },
    ],
  })

  const keyboardPadding = shouldApplyKbPadding &&
    RnKeyboard.isKeyboardShowing && {
      paddingBottom: RnKeyboard.keyboardHeight,
    }
  const scrollProps: ScrollViewProps = {
    keyboardShouldPersistTaps: 'always',
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y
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
      // React Native adds the keyboard as an inset just before App.tsx makes the
      // page shorter by it: counted twice, only about 117 pt were left and the
      // first typed letter scrolled the field under the header (seen at the
      // largest font). A changed contentInset puts the inset back to none
      containerProps.contentInset = {
        bottom: RnKeyboard.isKeyboardShowing ? 0.01 : 0,
      }
    }
  }
  const navigationShown = isNavigationShown({
    menu: props.menu as string,
    subMenu: props.subMenu as string,
    isTab: props.isTab,
    items: props.segment,
  })
  const large = isLarge()
  // large font: banner, search, tabs and the row under them scroll away with
  // the page, only Back and the title stay (a page with a back row and no title
  // too); a chat opens at its end and a web page is one full box, so those keep
  // them in the header
  const topInContent =
    large &&
    (!props.noTitle || !!props.onBack) &&
    (!props.fabRender || !!props.topInList) &&
    !props.isFullContent &&
    (!props.noScroll || !!props.topInList)
  const headerProps = {
    ...props,
    menu: props.menu as string,
    connection: bannerShown && !bannerLow ? connection : undefined,
    onBannerLayout: (e: LayoutChangeEvent) =>
      setBannerHeight(e.nativeEvent.layout.height),
  }
  const top =
    topInContent && hasHeaderTop(headerProps) ? (
      <HeaderTop {...headerProps} inContent />
    ) : undefined
  // board app-scrolled: search, tabs, hint and the row under them scroll away with the
  // list, only the small title stays
  // at a large font the whole top goes into the page instead (topInContent)
  const split =
    !large &&
    !props.noTitle &&
    !props.compact &&
    !props.transparent &&
    !!(props.search || navigationShown || props.segmentHint || props.below)
  // an empty top bar (no title, no back: keypad, in-call keypad) takes no room, like the design
  let headerSpace = props.noTitle
    ? 0
    : headerTitleHeight + (props.noBottomGap ? 0 : 8)
  if (props.onBack && !props.backOverlay) {
    headerSpace += 44 + (props.noTitle && !props.noBottomGap ? 8 : 0)
  }
  // a low banner is under the page's content: no room for it on top
  if (bannerShown && !bannerLow) {
    headerSpace += bannerHeight
  }
  // the part that scrolls away, with its bottom gap
  let lowerSpace = 0
  if (props.search) {
    lowerSpace += headerSearchHeight
    if (props.search.action && !props.segmentHint) {
      lowerSpace += searchRowGap
    }
  }
  if (navigationShown) {
    lowerSpace +=
      (props.search || props.segmentHint || !props.noTitle ? 12 : 0) +
      (props.segmentAction ? headerSearchHeight : 36)
  }
  if (props.segmentHint) {
    lowerSpace += segmentHintHeight
  }
  if (props.below) {
    lowerSpace += props.below.height
  }
  if (props.topPad) {
    lowerSpace += props.topPad
  }
  headerSpace += lowerSpace
  if (!props.noBottomGap) {
    lowerSpace += 8
  }
  // company page: the lock + host line under the title (Header css.Host: 8 + 18; compact -6 + 18 + 8)
  if (props.host) {
    headerSpace += props.compact ? 20 : 26
  }
  const titleShrink = headerTitleHeight - headerTitleCompactHeight
  if (
    !props.noTitle &&
    (props.compact || (props.noScroll && headerOverflow && !split))
  ) {
    headerSpace -= titleShrink
  } else if (!props.noTitle) {
    headerSpace += titleExtra
  }
  if (large && drawn.now) {
    headerSpace =
      !props.noTitle && (props.compact || (props.noScroll && headerOverflow))
        ? drawn.now
        : drawn.full || drawn.now
  }
  const listProps: ScrollViewProps = props.noScroll
    ? { ...scrollProps, contentContainerStyle: keyboardPadding || undefined }
    : {}
  // split: the fixed top at full size, and as the small bar over a scrolled list
  const topSpace = headerSpace - lowerSpace
  const compactTop = topSpace - titleShrink - titleExtra + splitBottomGap
  const lowerShift = topSpace - compactTop + lowerSpace
  const listUnder = split && !!props.noScroll && lists > 0
  const lowerProps = {
    search: props.search,
    segment: props.segment,
    segmentAction: props.segmentAction,
    segmentHint: props.segmentHint,
    menu: props.menu,
    subMenu: props.subMenu,
    isTab: props.isTab,
    noTitle: props.noTitle,
    noBottomGap: props.noBottomGap,
    below: props.below,
    topPad: props.topPad,
  }
  if (split && props.noScroll) {
    onScrollRef.current = scrollProps.onScroll
    Object.assign(listProps, {
      onScroll: onListScroll,
      contentContainerStyle: [keyboardPadding, { paddingTop: lowerShift }],
      onLayout: (e: LayoutChangeEvent) => {
        listHeight.current = e.nativeEvent.layout.height
      },
      // a list that now fits sends no scroll event: show the whole header again
      onContentSizeChange: (w: number, h: number) => {
        if (h <= listHeight.current) {
          toTop()
        }
      },
    })
  }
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
      onAccessibilityEscape={props.onAccessibilityEscape}
      style={[
        css.FullScreen,
        ctx.theme.t.bgDots && !props.transparent && getThemeCss().Layout,
        props.style,
      ]}
    >
      {!props.transparent && <ThemeTexture />}
      <Container {...containerProps}>
        <View
          style={{
            // a company page starts at the host line divider (board settings-page-error)
            height: listUnder
              ? compactTop
              : split && !props.noScroll
                ? topSpace
                : props?.isFullContent && !props.host
                  ? Math.max(0, headerSpace - 8)
                  : headerSpace,
          }}
        />
        {split && !props.noScroll && <HeaderLower {...lowerProps} />}
        {!props.noScroll && top}
        <LayoutListContext.Provider
          value={{
            ...listProps,
            register,
            top: props.noScroll ? top : undefined,
          }}
        >
          {props.children}
        </LayoutListContext.Provider>
        {bannerLow && (
          <ConnectionBanner
            status={connection}
            onLayout={headerProps.onBannerLayout}
          />
        )}
        <View
          style={
            props?.isFullContent || props.noEndSpace || props.toScreenEdge
              ? css.FooterSpaceFullContent
              : css.FooterSpaceInsideScroller
          }
        />
      </Container>
      {split && props.noScroll && (
        // one place in the tree, so the search field keeps its focus when the list goes
        <View
          pointerEvents='box-none'
          style={[css.LowerClip, { top: compactTop, height: lowerShift + 1 }]}
        >
          <Animated.View
            pointerEvents='box-none'
            style={[
              css.Lower,
              {
                top: topSpace - compactTop,
                transform: [
                  {
                    translateY: scrollY.interpolate({
                      inputRange: [0, Math.max(1, lowerShift)],
                      outputRange: [0, -Math.max(1, lowerShift)],
                      extrapolate: 'clamp',
                    }),
                  },
                ],
              },
            ]}
          >
            <HeaderLower {...lowerProps} compact={headerOverflow} />
          </Animated.View>
        </View>
      )}
      {props.isShowToastMessage && (
        <Toast
          isVisible
          title={props.incomingMessage || DEFAULT_TOAST_MESSAGE}
          containerStyles={{
            marginTop: split && headerOverflow ? compactTop : headerSpace,
            backgroundColor: v.colors.warning,
          }}
        />
      )}
      {!props.isTab && <View style={{ height: footerSpace }} />}
      <Footer {...props} menu={props.menu as string} />
      <Header
        {...headerProps}
        noTop={topInContent}
        split={split}
        compact={props.compact || headerOverflow}
        onTitleExtra={setTitleExtra}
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
