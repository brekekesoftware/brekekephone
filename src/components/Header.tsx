import type { FC, ReactNode } from 'react'
import { Fragment, useState } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'

import { mdiChevronLeft, mdiLock, mdiRefresh } from '#/assets/icons'
import { ConnectionBanner } from '#/components/ConnectionBanner'
import { CreateBtn } from '#/components/HeaderCreateBtn'
import type { HeaderDropdownItem } from '#/components/HeaderDropdown'
import {
  Dropdown,
  DropdownBtn,
  DropdownIconBtn,
} from '#/components/HeaderDropdown'
import type { SegmentItem } from '#/components/HeaderNavigation'
import { isNavigationShown, Navigation } from '#/components/HeaderNavigation'
import type { HeaderSearchProps } from '#/components/HeaderSearch'
import {
  HeaderSearch,
  searchRowGap,
  SquareButton,
} from '#/components/HeaderSearch'
import { Title } from '#/components/HeaderTitle'
import { PeerAvatar } from '#/components/PeerAvatar'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ThemeTexture } from '#/components/ThemeTexture'
import { v } from '#/components/variables'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import type { getConnectionStatus } from '#/utils/getConnectionStatus'
import { isLarge, isStacked, tall } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'

// design .help 8 over an 18 line, then .srow 12 over the search
export const segmentHintHeight = 38
export const splitBottomGap = 4

const css = StyleSheet.create({
  Header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  Outer: {
    backgroundColor: v.bg,
  },
  Outer__transparent: {
    borderBottomWidth: 0,
  },
  Nav: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    // a long back label ends with … inside the screen, like the design
    maxWidth: '100%',
    height: 44,
    paddingHorizontal: 8,
  },
  Nav__stacked: { paddingRight: 8 },
  NavRight__stacked: {
    position: 'relative',
    right: 0,
    alignSelf: 'flex-end',
    marginRight: 8,
  },
  HostText__large: { flexShrink: 1 },
  SegmentHint__large: { paddingTop: 8, paddingBottom: 4 },
  // flex: 0 is "0 1 0%" on web: the chevron box shrinks to 0 px and covers the label
  NavIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  NavText: {
    flexShrink: 1,
    fontSize: 16,
  },
  // design span.cancel: 0.5rem inside the 0.5rem nav padding
  NavText__plain: { marginLeft: 8 },
  Reload: {
    position: 'absolute',
    top: 0,
    right: 8,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  NavRight: {
    position: 'absolute',
    top: 0,
    right: 8,
    height: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  NavRightText: { fontSize: 16, fontWeight: '700' },
  // icon buttons at the right end of the back row (design .nav .navbtn, 44 px each)
  NavIcons: {
    position: 'absolute',
    top: 0,
    right: 8,
    flexDirection: 'row',
  },
  NavIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Host: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
  },
  // small header (design .pghd): the host sits right under the title
  Host__compact: { marginTop: -6, marginBottom: 1 },
  // the connection card sits right under the host: room for its g, p and y
  Host__banner: { marginBottom: 8 },
  HostText__compact: { marginLeft: 4 },
  HostText: {
    // design: 0.25rem gap plus the help icon's 0.25rem margin
    marginLeft: 8,
    fontSize: 12,
    lineHeight: 18,
  },
  Segment: {
    marginTop: 12,
  },
  // tabs and a square button side by side, 8 apart (the tabs keep their own 16 side margins)
  SegmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 16,
  },
  SegmentRowTabs: { flex: 1, marginRight: -8 },
  SegmentHint: {
    height: segmentHintHeight,
    paddingTop: 8,
    paddingHorizontal: 16,
    fontSize: 12,
    lineHeight: 18,
  },
  Bottom: {
    height: 8,
  },
  // the small title bar over a scrolled list: 40 + 4 = the board's 2.75rem
  Bottom__split: {
    height: splitBottomGap,
  },
  ButtonIcon__right: {
    position: 'absolute',
    top: 0,
    right: 30,
    flexDirection: 'row',
    bottom: 0,
    alignItems: 'center',
    paddingRight: 5,
  },
  Outer__bare: {
    borderBottomWidth: 0,
  },
  Outer__overlay: {
    backgroundColor: 'transparent',
    borderBottomWidth: 0,
  },
  // chat: the back row shows who you talk with (design .nav .peer)
  Peer: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  PeerName: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
  // with a title: a 44 px ⋮ box at the right end of the title line, centred on the
  //   words (full title: 8 + 36 / 2 = 26 px down; small title: 12 + 22 / 2 = 23 px)
  Drop__title: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 44,
    height: 44,
  },
  Drop__titleCompact: { top: 1 },
  // the 40 px grey square ends on the 16 px page margin, like the + beside search
  // A68: its middle is the title words' middle, 28 down, like the board
  Drop__titleSquare: { top: 6, right: 14 },
  // no title: the ⋮ sits at the right end of the back row
  Drop__navRow: {
    position: 'absolute',
    top: -44,
    right: 4,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ButtonIcon__navRow: {
    top: -44,
    bottom: undefined,
    height: 44,
  },
})

// large font: banner, search, tabs and the rest under the title can be taller
// than the screen; past this share of it they scroll among themselves, so the
// page under them keeps room and the back row and title stay
const underTitleShare = 0.38
// a web page's own name gets more: at 2.0 on a small Android phone its last line was
// cut at 0.38 while a call rings
const pageNameShare = 0.5
const UnderTitle = ({
  children,
  share = underTitleShare,
}: {
  children: ReactNode
  share?: number
}) => {
  const height = useWindowDimensions().height
  return isLarge() ? (
    <ScrollView
      style={{ maxHeight: Math.round(height * share) }}
      keyboardShouldPersistTaps='always'
      persistentScrollbar
    >
      {children}
    </ScrollView>
  ) : (
    children
  )
}

const WebPageName = ({ children }: { children: ReactNode }) => (
  <UnderTitle share={pageNameShare}>{children}</UnderTitle>
)

const getThemeCss = themed(t =>
  StyleSheet.create({
    Outer: {
      backgroundColor: t.bg,
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    // small bar (board app-scrolled): one thin line under it; a soft shadow only when the theme has no line
    OuterCompact: t.topRule ? {} : v.boxShadow,
    NavText: { color: t.action },
    PeerName: { color: t.text },
    Host: { color: t.text3 },
    LowerRule: {
      borderBottomWidth: t.topRule ? 1 : 0,
      borderBottomColor: t.line,
    },
    // design act 'danger': Delete (n) once something is ticked
    Danger: { color: t.missed },
  }),
)

// what sits under the title: in the header, or at a large font the first thing
// in the page, so it scrolls away with it (Layout)
type HeaderTopProps = Pick<
  HeaderProps,
  | 'menu'
  | 'subMenu'
  | 'isTab'
  | 'segment'
  | 'segmentAction'
  | 'segmentHint'
  | 'search'
  | 'below'
  | 'connection'
  | 'onBannerLayout'
  | 'bannerNoRetry'
  | 'noTitle'
  | 'onBack'
  | 'noBottomGap'
> & { inContent?: boolean }

const hasTabs = (p: HeaderTopProps) =>
  isNavigationShown({
    menu: p.menu as string,
    subMenu: p.subMenu as string,
    isTab: p.isTab,
    items: p.segment,
  })
export const hasHeaderTop = (p: HeaderTopProps) =>
  !!p.connection || !!p.search || !!p.segmentHint || !!p.below || hasTabs(p)

export const HeaderTop: FC<HeaderTopProps> = p => {
  const {
    menu,
    subMenu,
    isTab,
    segment,
    segmentAction,
    segmentHint,
    search,
    below,
    connection,
    onBannerLayout,
    bannerNoRetry,
    noTitle,
    onBack,
    noBottomGap,
  } = p
  const tcss = getThemeCss()
  const content = (
    <>
      {connection && onBannerLayout && (
        <ConnectionBanner
          status={connection}
          onLayout={onBannerLayout}
          noRetry={bannerNoRetry}
          bare={noTitle && !onBack}
        />
      )}
      {search && segmentHint === undefined && (
        // design .srow (search with a button beside it) adds 0.75rem over it
        <View style={search.action && { marginTop: searchRowGap }}>
          <HeaderSearch {...search} />
        </View>
      )}
      {hasTabs(p) && (
        // design .seg: 0.75rem over the tabs, also with no search over them (Chat, Webchat tabs)
        <View
          style={[
            (search || segmentHint || !noTitle) && css.Segment,
            segmentAction && css.SegmentRow,
          ]}
        >
          <View style={segmentAction && css.SegmentRowTabs}>
            <Navigation
              isTab={isTab}
              menu={menu as string}
              subMenu={subMenu as string}
              items={segment}
            />
          </View>
          {segmentAction && <SquareButton {...segmentAction} />}
        </View>
      )}
      {!!segmentHint && (
        <RnText
          style={[
            css.SegmentHint,
            tcss.Host,
            tall(segmentHintHeight, 0),
            isLarge() && css.SegmentHint__large,
          ]}
        >
          {segmentHint}
        </RnText>
      )}
      {/* segmentHint '' keeps the search under the tabs with no help line (board transfer-none) */}
      {search && segmentHint !== undefined && (
        <View
          style={!segmentHint && search.action && { marginTop: searchRowGap }}
        >
          <HeaderSearch {...search} />
        </View>
      )}
      {/* Layout gives an empty bar (no title, no back) no room, so no 8 px over the page */}
      {below && (
        <View style={[{ height: below.height }, tall(below.height, 0)]}>
          {below.node}
        </View>
      )}
    </>
  )
  if (!p.inContent) {
    return content
  }
  return (
    <View>
      {content}
      {!noBottomGap && !(connection && bannerNoRetry) && (
        <View style={css.Bottom} />
      )}
    </View>
  )
}

// A66 (board app-scrolled): on a list page only the small title stays; this part is
// drawn by Layout inside the scroll content, or over the list, and scrolls away
export const HeaderLower: FC<
  HeaderTopProps & { compact?: boolean; topPad?: number }
> = p => {
  const tcss = getThemeCss()
  return (
    <View
      style={[
        !p.compact && tcss.LowerRule,
        !!p.topPad && { paddingBottom: p.topPad },
      ]}
    >
      {/* the banner stays in the header: this part is only for normal size */}
      <HeaderTop {...p} connection={undefined} />
      {!p.noBottomGap && <View style={css.Bottom} />}
    </View>
  )
}

type HeaderProps = Partial<{
  // the parts under the title are drawn by HeaderLower (they scroll away)
  split: boolean
  compact: boolean
  dropdown: HeaderDropdownItem[]
  dropdownTitle: string
  menu: string
  onBack(): void
  // '' shows the chevron only (call page with captions: the name line sits beside it)
  backLabel: string
  // the back label alone, no chevron (design .nav > span.cancel: Cancel on Delete entries)
  backPlain: boolean
  onReload(): void
  host: string
  onCreate(): void
  search: HeaderSearchProps
  segment: SegmentItem[]
  // a square button at the right of the tabs (design .srow .iconbtn: Call voicemail)
  segmentAction: { icon: string; label: string; onPress(): void }
  segmentHint: string
  subMenu: string
  title: string
  // the title is a stand-in ('No name'): grey (board contacts-pb-unnamed)
  titleMuted?: boolean
  noTitle: boolean
  transparent: boolean
  isTab?: boolean
  iconRights?: string[]
  iconRightColors?: string[]
  iconRightFuncs?: Function[]
  connection: ReturnType<typeof getConnectionStatus>
  onBannerLayout(e: LayoutChangeEvent): void
  // the big title took a 2nd line (board app-long-title): extra room under the header
  onTitleExtra?(extra: number): void
  // the drawn height of the whole header, for Layout with a large font
  onHeight?(height: number): void
  bannerNoRetry?: boolean
  noTopRule?: boolean
  // no 8 pt under the Back row: the video card sits right under it (design call-video-full)
  noBottomGap?: boolean
  backOverlay?: boolean
  // back and icon colour over a dark page (video call)
  navColor?: string
  // extra room under the title (Recents under the ringing card: the design's 2rem)
  topPad?: number
  // a fixed-height row under the tabs (Contacts: My status, design .top .setrow)
  below?: { node: ReactNode; height: number }
  // chat: photo and name in the back row instead of a back label
  peer?: { name: string; avatar?: string; group?: boolean; icon?: string }
  // a text button at the right end of the back row (design .nav .save; grey while off)
  navRight?: {
    label: string
    onPress(): void
    off?: boolean
    danger?: boolean
  }
  // icon buttons at the right end of the back row (chat: call, video call)
  navIcons?: { path: string; label: string; onPress(): void }[]
  // the part under the title is drawn by Layout, in the page
  noTop?: boolean
}>
export const Header: FC<HeaderProps> = p => {
  const {
    compact,
    dropdown,
    onBack,
    backLabel,
    backPlain,
    onReload,
    host,
    onCreate,
    title,
    titleMuted,
    dropdownTitle,
    noTitle,
    transparent,
    iconRights,
    iconRightColors,
    iconRightFuncs,
    connection,
    onBannerLayout,
    onTitleExtra,
    bannerNoRetry,
    noTopRule,
    noBottomGap,
    backOverlay,
    navColor,
    topPad,
    peer,
    split,
    navRight,
    navIcons,
  } = p
  const [dropdownActive, setDropdownActive] = useState(false)
  // with a back row the ⋮ sits at its right end, title or not (design:
  // Other settings)
  const navDrop = !!dropdown && !!onBack
  const onPressRightIcons = (i: number) => {
    if (iconRights && iconRights[i]) {
      iconRightFuncs?.[i]?.()
    }
  }
  const tcss = getThemeCss()
  // a web page's own name can be very long: at a large font it scrolls in its place
  // with the address, or it takes the whole screen
  const PageName = host ? WebPageName : Fragment
  return (
    <>
      <View
        style={css.Header}
        pointerEvents='box-none'
        onLayout={e => p.onHeight?.(e.nativeEvent.layout.height)}
      >
        <View
          style={[
            css.Outer,
            tcss.Outer,
            compact && !transparent && tcss.OuterCompact,
            transparent && !connection && css.Outer__transparent,
            // the rule moves under the lower part, which scrolls away (HeaderLower)
            split && !compact && css.Outer__bare,
            // nothing in the bar (in-call keypad): no rule under it, like the design
            ((noTitle && !onBack && !iconRights?.length) || noTopRule) &&
              css.Outer__bare,
            // the back row floats over the page: the page shows through it
            backOverlay && css.Outer__overlay,
            !split && !!topPad && { paddingBottom: topPad },
          ]}
          pointerEvents={backOverlay ? 'box-none' : 'auto'}
        >
          {!transparent && !backOverlay && <ThemeTexture />}
          {onBack && (
            <RnTouchableOpacity
              onPress={onBack}
              style={[
                css.Nav,
                tall(44),
                // a text button at the right keeps its room beside the label
                !!navRight && isStacked() && css.Nav__stacked,
                // a long name ends with … before the icons on its right
                !!navIcons?.length && {
                  paddingRight: 8 + 44 * (navIcons.length + (navDrop ? 1 : 0)),
                },
              ]}
            >
              {!backPlain && (
                <RnIcon
                  path={mdiChevronLeft}
                  size={28}
                  color={navColor || tcss.NavText.color}
                  style={css.NavIcon}
                />
              )}
              {peer ? (
                <View style={css.Peer}>
                  <PeerAvatar {...peer} />
                  <RnText
                    singleLine
                    // the chat page's title: it stops growing like a big one,
                    // or a long group name takes the room of the messages
                    maxFontSizeMultiplier={
                      isLarge() ? maxScale.title : undefined
                    }
                    style={[css.PeerName, tcss.PeerName]}
                  >
                    {peer.name}
                  </RnText>
                </View>
              ) : backLabel === '' ? null : (
                <RnText
                  singleLine
                  style={[
                    css.NavText,
                    tcss.NavText,
                    backPlain && css.NavText__plain,
                  ]}
                >
                  {backLabel || intl`Back`}
                </RnText>
              )}
            </RnTouchableOpacity>
          )}
          {!!navIcons?.length && (
            // a ⋮ in the back row sits right of the icons (group chat)
            <View style={[css.NavIcons, navDrop && { right: 48 }]}>
              {navIcons.map(n => (
                <RnTouchableOpacity
                  key={n.label}
                  accessibilityLabel={n.label}
                  accessibilityRole='button'
                  onPress={n.onPress}
                  style={css.NavIconBtn}
                >
                  <RnIcon
                    path={n.path}
                    size={24}
                    color={navColor || tcss.NavText.color}
                    style={css.NavIcon}
                  />
                </RnTouchableOpacity>
              ))}
            </View>
          )}
          {navRight && (
            // with a large font it takes its own line under the back label
            <RnTouchableOpacity
              onPress={navRight.off ? undefined : navRight.onPress}
              style={[
                css.NavRight,
                tall(44),
                isStacked() && css.NavRight__stacked,
              ]}
            >
              <RnText
                style={[
                  css.NavRightText,
                  navRight.off
                    ? tcss.Host
                    : navRight.danger
                      ? tcss.Danger
                      : tcss.NavText,
                ]}
              >
                {navRight.label}
              </RnText>
            </RnTouchableOpacity>
          )}
          {onReload && (
            <RnTouchableOpacity
              accessibilityLabel={intl`Reload`}
              onPress={onReload}
              style={css.Reload}
            >
              <RnIcon
                path={mdiRefresh}
                size={24}
                color={navColor || tcss.NavText.color}
                style={css.NavIcon}
              />
            </RnTouchableOpacity>
          )}
          <View>
            <PageName>
              {!noTitle && (
                <Title
                  endRoom={!navDrop && (!!dropdown || !!iconRights?.length)}
                  // a web page's name is long: at a large font it takes the small title's size
                  compact={!!compact || (isLarge() && !!host)}
                  left={!!compact && !!host}
                  largeLeft={!!host}
                  title={title as string}
                  muted={titleMuted}
                  onExtra={onTitleExtra}
                />
              )}
              {!!host && (
                <View
                  style={[
                    css.Host,
                    compact && css.Host__compact,
                    !!connection && css.Host__banner,
                  ]}
                >
                  <RnIcon
                    path={mdiLock}
                    size={14}
                    color={tcss.Host.color}
                    style={css.NavIcon}
                  />
                  <RnText
                    singleLine
                    style={[
                      css.HostText,
                      // a long host wraps beside the lock
                      isLarge() && css.HostText__large,
                      compact && css.HostText__compact,
                      tcss.Host,
                    ]}
                  >
                    {host}
                  </RnText>
                </View>
              )}
            </PageName>
            {iconRights && iconRights.length > 0 && (
              <View
                style={[
                  css.ButtonIcon__right,
                  { right: dropdown && !navDrop ? 48 : 5 },
                  // board .pghd: the X box ends 8 from the edge, under a floating ringing card
                  !!compact && !!host && { right: 13 },
                  noTitle && onBack && css.ButtonIcon__navRow,
                ]}
              >
                {iconRights?.map((_, i) => (
                  <RnTouchableOpacity
                    key={i}
                    onPress={e => onPressRightIcons(i)}
                  >
                    <RnIcon path={_} color={iconRightColors?.[i]} />
                  </RnTouchableOpacity>
                ))}
              </View>
            )}
            {dropdown && (
              <View
                style={
                  navDrop
                    ? css.Drop__navRow
                    : noTitle
                      ? undefined
                      : [
                          css.Drop__title,
                          compact && css.Drop__titleCompact,
                          dropdown.length === 1 &&
                            !!dropdown[0].icon &&
                            css.Drop__titleSquare,
                        ]
                }
              >
                {dropdown.length === 1 && dropdown[0].icon ? (
                  <DropdownIconBtn item={dropdown[0]} />
                ) : (
                  <DropdownBtn onPress={() => setDropdownActive(true)} />
                )}
              </View>
            )}
          </View>
          {isLarge() ? (
            !p.noTop && (
              <UnderTitle>
                <HeaderTop {...p} />
              </UnderTitle>
            )
          ) : (
            <>
              {connection && onBannerLayout && (
                <ConnectionBanner
                  status={connection}
                  onLayout={onBannerLayout}
                  noRetry={bannerNoRetry}
                  bare={noTitle && !onBack}
                />
              )}
              {!split && <HeaderTop {...p} connection={undefined} />}
            </>
          )}
          {split
            ? compact && <View style={css.Bottom__split} />
            : !noBottomGap &&
              !(noTitle && !onBack) &&
              // the sign-in refused banner's own 12 px is the one gap above the form (design)
              !(connection && bannerNoRetry) && <View style={css.Bottom} />}
        </View>
      </View>
      {dropdown && dropdownActive && (
        <Dropdown
          close={() => setDropdownActive(false)}
          compact={compact as boolean}
          dropdown={dropdown}
          title={dropdownTitle || (title as string) || peer?.name}
        />
      )}
      {
        /* No compact mode, should only use in the noScroll layout (such as the account list page)
       Can not use together with dropdown */
        !dropdown && onCreate && (
          <CreateBtn onPress={onCreate} white={transparent as boolean} />
        )
      }
    </>
  )
}
