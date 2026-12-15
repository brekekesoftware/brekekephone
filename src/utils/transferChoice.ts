export type TransferKind = 'ask' | 'attended' | 'blind'

// never set means on: the customer asked for an option, so the two icons stay by default
export const twoTransferIconsOn = (stored: string | null) => stored !== '0'

export const transferRowKinds = (
  twoIcons: boolean,
  talkFirst: boolean,
): { buttons: TransferKind[]; tap: TransferKind } =>
  twoIcons
    ? { buttons: ['attended', 'blind'], tap: talkFirst ? 'attended' : 'blind' }
    : { buttons: ['ask'], tap: 'ask' }
