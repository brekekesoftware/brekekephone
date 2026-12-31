package com.brekeke.phonedev.utils;

import java.util.concurrent.ConcurrentMap;

/** Pure call rules, kept free of android classes so they run in JUnit. */
public final class CallRules {
  private CallRules() {}

  // a launched IncomingCallActivity is counted before its onCreate runs (seconds on a cold start)
  public static final long ACTIVITY_LAUNCH_GRACE_MS = 10000;

  /**
   * activitiesSize is orphaned only when no screen exists, none is waiting for Telecom, and no
   * screen was launched recently: a second push while the first screen is still starting must
   * keep the count, else neither screen shows the other call (background calls button).
   */
  public static boolean isOrphanedActivitiesSize(
      int activitiesSize,
      boolean noActivities,
      boolean noPendingShowCallbacks,
      long msSinceLastLaunch) {
    return activitiesSize > 0
        && noActivities
        && noPendingShowCallbacks
        && msSinceLastLaunch > ACTIVITY_LAUNCH_GRACE_MS;
  }

  /**
   * With push off no push prepares the native call screen, so js asks for it. Only the unlocked app
   * in front keeps the in-app banner instead.
   */
  public static boolean needsCallScreenWithoutPush(boolean locked, boolean appActive) {
    return locked || !appActive;
  }

  /**
   * A push and the SIP invite of one call must share one uuid, so only one screen shows. owners is
   * pn-id to uuid for live calls, noPush holds the uuids claimed by SIP. Returns the uuid to use.
   * A newer push takes over from an older push (pn-id restarts after a PBX restart).
   */
  public static String claimByPush(
      ConcurrentMap<String, String> owners,
      ConcurrentMap<String, Boolean> noPush,
      String pnId,
      String uuid) {
    if (pnId == null || pnId.isEmpty()) {
      return uuid;
    }
    return owners.compute(pnId, (k, old) -> old != null && noPush.containsKey(old) ? old : uuid);
  }

  public static String claimWithoutPush(
      ConcurrentMap<String, String> owners,
      ConcurrentMap<String, Boolean> noPush,
      String pnId,
      String uuid) {
    if (pnId == null || pnId.isEmpty()) {
      return uuid;
    }
    return owners.computeIfAbsent(
        pnId,
        k -> {
          noPush.put(uuid, true);
          return uuid;
        });
  }
}
