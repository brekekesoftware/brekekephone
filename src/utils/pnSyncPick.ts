// a changed push token must reach every account with push on, also ones already synced
export const skipPnSync = (
  a: {
    pushNotificationEnabled?: boolean
    pushNotificationEnabledSynced?: boolean
  },
  tokenChanged: boolean,
) =>
  !!a.pushNotificationEnabledSynced &&
  !(tokenChanged && a.pushNotificationEnabled)
