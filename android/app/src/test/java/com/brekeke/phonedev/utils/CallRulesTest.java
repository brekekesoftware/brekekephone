package com.brekeke.phonedev.utils;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

// ISSCALLAUDIO-009: killed app, two push calls. The 2nd push came while the 1st screen was
// launched but not created yet; the count was reset to 0, so no screen showed the
// '1 OTHER CALL IS IN BACKGROUND' button.
public class CallRulesTest {
  @Test
  public void secondPushWhileFirstScreenStartsKeepsTheCount() {
    assertFalse(CallRules.isOrphanedActivitiesSize(1, true, true, 800));
  }

  @Test
  public void countWithNoScreenLongAfterLaunchIsOrphaned() {
    assertTrue(CallRules.isOrphanedActivitiesSize(1, true, true, 60000));
  }

  @Test
  public void countWithAScreenOrPendingCallbackIsNotOrphaned() {
    assertFalse(CallRules.isOrphanedActivitiesSize(1, false, true, 60000));
    assertFalse(CallRules.isOrphanedActivitiesSize(1, true, false, 60000));
    assertFalse(CallRules.isOrphanedActivitiesSize(0, true, true, 60000));
  }
}
