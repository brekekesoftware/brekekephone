import { toJS } from 'mobx'
import { observer } from 'mobx-react'
import type { FC, MutableRefObject, ReactElement } from 'react'
import { Fragment, useEffect, useRef } from 'react'
import type { ViewProps } from 'react-native'
import { StyleSheet, TouchableWithoutFeedback, View } from 'react-native'

import { mdiChevronRight, mdiMoreHoriz, mdiPhone } from '#/assets/icons'
import type { UcBuddy } from '#/brekekejs'
import type { UserItemProps } from '#/components/ContactUserItem'
import { UserItem } from '#/components/ContactUserItem'
import { Dropdown } from '#/components/Dropdown'
import type { DropdownItemProps } from '#/components/DropdownItem'
import { LayoutSectionList } from '#/components/Layout'
import { RnIcon } from '#/components/RnIcon'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { isIos } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { DropdownPosition } from '#/stores/RnDropdown'
import { RnDropdown } from '#/stores/RnDropdown'
import type { GroupUserSectionListData } from '#/stores/userStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'

const css = StyleSheet.create({
  container: {
    marginTop: 15,
  },
  // edit mode group row: the list's section title look, a chevron to fold, ⋯ for the group menu
  headerSectionList: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 4,
    marginTop: 12,
  },
  leftSection: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editGroupIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  containerDropdown: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  disableMarginTop: { marginTop: 0 },
  // design .gh: chevron, group name, count; the count fills the row in view mode
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 12,
    paddingBottom: 4,
    paddingLeft: 16,
    paddingRight: 16,
  },
  chevron: { flexGrow: 0 },
  chevronOpen: { transform: [{ rotate: '90deg' }] },
})

const countTextStyle = (end?: boolean) => ({
  flex: 1,
  color: ctx.theme.t.text3,
  fontSize: 14,
  lineHeight: 20,
  fontVariant: ['tabular-nums' as const],
  textAlign: end ? ('right' as const) : ('left' as const),
})

const headTextStyle = () => ({
  flexShrink: 1,
  color: ctx.theme.t.text2,
  fontSize: 14,
  lineHeight: 20,
  fontWeight: '600' as const,
})

type ContactSectionListProps = {
  sectionListData: GroupUserSectionListData[]
  isEditMode?: boolean
  ddItems?: DropdownItemProps[]
  onGroupMenu?(index: number): void
  // false: the group has nothing to do, so no ⋯
  hasGroupMenu?(index: number): boolean
  transferRow?(id: string, name: string): UserItemProps
  // large font: what the page shows instead of the rows (loading, no results)
  empty?: ReactElement
}
export const ContactSectionList: FC<ViewProps & ContactSectionListProps> =
  observer(p => {
    const sectionHeaderRefs = useRef<View[]>([])
    const reCalculatedLayoutDropdownTimeoutId = useRef<number>(0)

    useEffect(() => {
      RnDropdown.setShouldUpdatePosition(true)
      return () => {
        sectionHeaderRefs.current = []
        if (reCalculatedLayoutDropdownTimeoutId.current) {
          BackgroundTimer.clearTimeout(
            reCalculatedLayoutDropdownTimeoutId.current,
          )
        }
      }
    }, [])

    useEffect(() => {
      if (p.isEditMode && RnDropdown.shouldUpdatePosition) {
        // recalculate position header dropdown
        RnDropdown.setShouldUpdatePosition(false)
        calculateSectionHeaderPosition()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [p.isEditMode, RnDropdown.shouldUpdatePosition])

    const clearConnectTimeoutId = () => {
      if (reCalculatedLayoutDropdownTimeoutId.current) {
        BackgroundTimer.clearTimeout(
          reCalculatedLayoutDropdownTimeoutId.current,
        )
        reCalculatedLayoutDropdownTimeoutId.current = 0
      }
    }

    const calculateSectionHeaderPosition = () => {
      if (reCalculatedLayoutDropdownTimeoutId.current) {
        clearConnectTimeoutId()
      }
      // must wrap in setTimeout to make sure the header view has completed render
      reCalculatedLayoutDropdownTimeoutId.current = BackgroundTimer.setTimeout(
        () => {
          reCalculatedLayoutDropdownTimeoutId.current = 0
          const listDropdownPosition: DropdownPosition[] = []
          sectionHeaderRefs.current.forEach((ref: View, index) => {
            if (ref) {
              ref.measure((fx, fy, w, h, px, py) => {
                listDropdownPosition.push({
                  top: isIos ? py : py + h,
                  right: 20,
                })
                // after get all section list dropdown position
                if (index === sectionHeaderRefs.current.length - 1) {
                  RnDropdown.setPositions(listDropdownPosition)
                  RnDropdown.setHeaderHeight(h)
                }
              })
            }
          })
        },
        500,
      )
    }

    const { openedIndex, positions } = RnDropdown

    const sectionListData: GroupUserSectionListData[] = toJS(p.sectionListData) // p.sectionListData

    return (
      <Fragment>
        <LayoutSectionList
          sections={p.empty ? [] : sectionListData}
          ListEmptyComponent={p.empty}
          keyExtractor={item => item.user_id}
          renderItem={({
            item,
            index,
            section,
          }: {
            item: UcBuddy
            index: Number
            section: GroupUserSectionListData
          }) => (
            <RenderItemUser
              sectionListData={sectionListData}
              item={item}
              title={section.title}
              isEditMode={p?.isEditMode}
              transferRow={p?.transferRow}
            />
          )}
          renderSectionHeader={({ section: { title, data } }) => (
            <RenderHeaderSection
              sectionHeaderRefs={sectionHeaderRefs}
              sectionListData={sectionListData}
              isEditMode={p.isEditMode}
              title={title}
              data={data}
              onGroupMenu={p.onGroupMenu}
              hasGroupMenu={p.hasGroupMenu}
            />
          )}
        />
        {openedIndex >= 0 && (
          <TouchableWithoutFeedback onPress={() => RnDropdown.close()}>
            <View style={css.containerDropdown}>
              <Dropdown position={positions[openedIndex]} items={p.ddItems} />
            </View>
          </TouchableWithoutFeedback>
        )}
      </Fragment>
    )
  })
type ItemUser = {
  sectionListData: GroupUserSectionListData[]
  item: UcBuddy
  title: string
  isEditMode?: boolean
  transferRow?(id: string, name: string): UserItemProps
}
const RenderItemUser = observer(
  ({ sectionListData, item, title, isEditMode, transferRow }: ItemUser) => {
    const index = sectionListData.findIndex(i => i.title === title)
    const hidden = RnDropdown.hiddenIndexes.some(idx => idx === index)

    return !hidden ? (
      <View
        key={`ItemUser-${item.user_id}-${index}`}
        onLayout={e => {
          RnDropdown.setItemHeight(e.nativeEvent.layout.height)
        }}
      >
        {isEditMode ? (
          <RnTouchableOpacity
            onPress={() => ctx.user.selectUserId(item.user_id)}
            disabled={ctx.user.isSelectedAddAllUser}
          >
            <UserItem
              id={item.user_id}
              name={item.name || item.user_id}
              avatar={item.profile_image_url}
              disabled={ctx.user.isSelectedAddAllUser}
              isSelected={
                ctx.user.isSelectedAddAllUser ||
                ctx.user.selectedUserIds[item.user_id]
              }
              onSelect={() => ctx.user.selectUserId(item.user_id)}
              isSelection
            />
          </RnTouchableOpacity>
        ) : !transferRow ? (
          <UserItem
            isContact
            iconFuncs={[() => ctx.call.startCall(item.user_id)]}
            loadings
            icons={[mdiPhone]}
            id={item.user_id}
            name={item.name}
            avatar={item.profile_image_url}
            status={item.status}
            canTouch
            onPress={
              ctx.auth.getCurrentAccount()?.ucEnabled
                ? () => ctx.nav.goToPageChatDetail({ buddy: item.user_id })
                : undefined
            }
          />
        ) : (
          <UserItem
            isContact
            id={item.user_id}
            name={item.name}
            avatar={item.profile_image_url}
            status={item.status}
            canTouch
            {...transferRow(item.user_id, item.name)}
          />
        )}
      </View>
    ) : null
  },
)
type SectionHeader = {
  sectionHeaderRefs: MutableRefObject<View[]>
  sectionListData: GroupUserSectionListData[]
  isEditMode?: boolean
  title: string
  data: readonly UcBuddy[]
  onGroupMenu?(index: number): void
  hasGroupMenu?(index: number): boolean
}

const RenderHeaderSection = observer(
  ({
    sectionHeaderRefs,
    sectionListData,
    isEditMode,
    title,
    data,
    onGroupMenu,
    hasGroupMenu,
  }: SectionHeader) => {
    const index = sectionListData.findIndex(i => i.title === title)
    const hidden = RnDropdown.hiddenIndexes.some(i => i === index)
    const chevron = (
      <RnIcon
        path={mdiChevronRight}
        color={ctx.theme.t.text3}
        size={20}
        style={[css.chevron, !hidden && css.chevronOpen]}
      />
    )

    if (!isEditMode) {
      const onlyNoGroup =
        title === `(${intl`No group`})` &&
        sectionListData.every(s => s.title === title || !s.data.length)
      const all =
        ctx.user.dataGroupAllUser.find(g => g.title === title)?.data || data
      const count = ctx.auth.getCurrentAccount()?.ucEnabled
        ? intl`${all.filter(u => ctx.user.userOnline[u.user_id]).length} of ${all.length} online`
        : `${data.length}`
      return onlyNoGroup ? null : (
        <RnTouchableOpacity
          onPress={() => RnDropdown.toggleSection(index, data.length)}
          style={css.groupHead}
        >
          {chevron}
          <RnText singleLine style={headTextStyle()}>
            {title}
          </RnText>
          <RnText singleLine style={countTextStyle(true)}>
            {count}
          </RnText>
        </RnTouchableOpacity>
      )
    }
    const chosen = ctx.user.isSelectedAddAllUser
      ? data.length
      : data.filter(u => ctx.user.selectedUserIds[u.user_id]).length

    const isDisableMarginTop =
      !sectionListData[index - 1]?.data?.length ||
      RnDropdown.hiddenIndexes.some(idx => idx === index - 1)

    return (
      <RnTouchableOpacity
        onPress={() => RnDropdown.toggleSection(index, data.length)}
      >
        <View
          style={[
            css.headerSectionList,
            isDisableMarginTop && css.disableMarginTop,
          ]}
          ref={c => {
            if (c && isEditMode) {
              sectionHeaderRefs.current[index] = c
            }
          }}
        >
          <Fragment>
            <View style={css.leftSection}>
              {chevron}
              <RnText singleLine style={headTextStyle()}>
                {title}
              </RnText>
              <RnText singleLine style={countTextStyle()}>
                {`${chosen}/${data.length}`}
              </RnText>
            </View>
            {isEditMode && (!hasGroupMenu || hasGroupMenu(index)) && (
              <RnTouchableOpacity
                style={css.editGroupIcon}
                onPress={() => {
                  if (onGroupMenu) {
                    onGroupMenu(index)
                    return
                  }
                  if (RnDropdown.hiddenIndexes.some(i => i === index)) {
                    RnDropdown.toggleSection(index, data.length)
                  }
                  RnDropdown.toggle(index)
                }}
              >
                <RnIcon
                  path={mdiMoreHoriz}
                  color={ctx.theme.t.action}
                  size={22}
                />
              </RnTouchableOpacity>
            )}
          </Fragment>
        </View>
      </RnTouchableOpacity>
    )
  },
)
