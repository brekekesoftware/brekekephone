import type { Call } from '#/stores/Call'
import { ctx } from '#/stores/ctx'
import { firstPhoto } from '#/utils/checkImageUrl'
import { realAvatar } from '#/utils/realAvatar'

// board call-bar: the caller's face in the call bar and the other-calls rows.
// The PBX picture can be a web page (the page card on the call screen): then the
// talking picture or the caller's UC photo is the face; none = no photo.
export const callPhoto = (
  c: Pick<
    Call,
    | 'answered'
    | 'incoming'
    | 'talkingImageUrl'
    | 'partyImageUrl'
    | 'pbxTenant'
    | 'partyNumber'
  >,
) =>
  firstPhoto(
    c.answered ? realAvatar(c.talkingImageUrl) : undefined,
    realAvatar(c.partyImageUrl),
    realAvatar(ctx.call.ucPhotoOf(c)),
  )
