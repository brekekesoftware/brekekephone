package com.brekeke.phonedev.utils;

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
}
