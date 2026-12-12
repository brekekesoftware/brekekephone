import { toJS } from 'mobx'
import { observer } from 'mobx-react'
import type { FC, MutableRefObject } from 'react'
import { Fragment, useEffect, useRef } from 'react'
import type { ViewProps } from 'react-native'
import { StyleSheet, TouchableWithoutFeedback, View } from 'react-native'

import {
  mdiMenuDown,
  mdiMenuRight,
  mdiMoreHoriz,
  mdiPhone,
} from '#/assets/icons'
import type { UcBuddy } from '#/brekekejs'
import { SectionTitle, UserItem } from '#/components/ContactUserItem'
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
    paddingLeft: 12,
    paddingRight: 8,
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
  onTransfer?(id: string): void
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
          sections={sectionListData}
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
              onTransfer={p?.onTransfer}
            />
          )}
          renderSectionHeader={({ section: { title, data } }) => (
            <RenderHeaderSection
              sectionHeaderRefs={sectionHeaderRefs}
              sectionListData={sectionListData}
              isEditMode={p.isEditMode}
              title={title}
              data={data}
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
  onTransfer?(id: string): void
}
const RenderItemUser = observer(
  ({ sectionListData, item, title, isEditMode, onTransfer }: ItemUser) => {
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
        ) : !onTransfer ? (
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
            onPress={() => onTransfer(item.user_id)}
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
}

const RenderHeaderSection = observer(
  ({
    sectionHeaderRefs,
    sectionListData,
    isEditMode,
    title,
    data,
  }: SectionHeader) => {
    const index = sectionListData.findIndex(i => i.title === title)
    const hidden = RnDropdown.hiddenIndexes.some(i => i === index)
    const titleHeaderRender = ctx.user.getHeaderTitle(title, data, isEditMode)

    if (!isEditMode) {
      const onlyNoGroup =
        title === `(${intl`No group`})` &&
        sectionListData.every(s => s.title === title || !s.data.length)
      return onlyNoGroup ? null : (
        <RnTouchableOpacity
          onPress={() => RnDropdown.toggleSection(index, data.length)}
        >
          <SectionTitle title={`${titleHeaderRender}${hidden ? ' ›' : ''}`} />
        </RnTouchableOpacity>
      )
    }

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
              <View>
                <RnIcon
                  path={hidden ? mdiMenuRight : mdiMenuDown}
                  color={ctx.theme.t.text2}
                  size={20}
                />
              </View>
              <RnText singleLine style={headTextStyle()}>
                {titleHeaderRender}
              </RnText>
            </View>
            {isEditMode && (
              <RnTouchableOpacity
                style={css.editGroupIcon}
                onPress={() => {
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
