import type { Pbx } from '#/brekekejs'

// a closed PAL socket fails every call with 'Not Opened' and never opens again
export const isPalOpen = (client: Pbx | undefined): boolean =>
  (client as any)?.socket?.readyState === 1
