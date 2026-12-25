@authenticated
Feature: Working without the server
  Changes made while the server can't be reached are never lost without the dispatcher being told
  (src/lib/offline).

  Background:
    Given I have created an event and am on the dispatch page

  Scenario: Two tabs offline both keep their changes
    Given a second tab is open on the same event
    When the browser goes offline
    And I log a call at "Tab One" and the second tab logs one at "Tab Two"
    Then both tabs should show 2 changes waiting
    When the browser goes back online
    Then the board status should say "Connected"
    And after a reload I should see calls at "Tab One" and "Tab Two"

  Scenario: A server that is down behind a working proxy keeps the change
    When the database answers 503
    And I open the quick call modal
    And I log a call with location "Proxy Gate" and complaint "Dizzy"
    Then the board status should say "Offline, 1 waiting"
    And the call should appear in the call list
    When the database answers again
    Then the board status should say "Connected"
    And after a reload the call should still be in the call list

  Scenario: A refused change is shown with why, and goes only when discarded
    Given an older version left a change to a call that was since deleted
    When I reload the board
    Then the board status should say "1 not saved"
    When I open the unsent changes
    Then the unsent changes should say "by the stairs"
    And the unsent changes should say "Someone deleted it"
    When I discard the refused change
    Then the board status should say "Connected"

  Scenario: A full event says so and keeps what was typed
    Given the event has no room left
    When I open the quick call modal
    And I log a call with location "Late Gate" and complaint "Dizzy"
    Then the board status should say "1 not saved"
    When I open the unsent changes
    Then the unsent changes should say "This event is full"
    And the unsent changes should say "Late Gate"

  Scenario: The dispatcher is told when the browser can't keep a change
    When this browser's storage is full
    And the browser goes offline
    And I open the quick call modal
    And I log a call with location "Full Gate" and complaint "Dizzy"
    Then the board status should say "1 at risk"
    And a notice should say "will be lost if you close this tab"
    When the browser goes back online
    Then the board status should say "Connected"
    And after a reload the call should still be in the call list

  @slow
  Scenario: The idle lock waits for the connection when no offline PIN is set
    Given the organization uses the idle lock
    When the browser goes offline
    And nobody has touched this browser for a day
    Then the board should say it won't lock until the connection is back
    When the browser goes back online
    Then the board should be locked

  @slow
  Scenario: An offline PIN unlocks the board with no connection
    Given the organization uses the idle lock
    And this browser has the offline PIN "246810"
    When the browser goes offline
    And nobody has touched this browser for a day
    Then the board should be locked
    When I enter the offline PIN "111111"
    Then the lock should say "That PIN is not right."
    When I enter the offline PIN "246810"
    Then the board should be unlocked

  @slow
  Scenario: The board reloads with no connection and keeps its calls
    When I open the quick call modal
    And I log a call with location "Before Outage" and complaint "Dizzy"
    And the board is ready for no connection
    And the browser goes offline
    And I log another call at "During Outage"
    And I reload the board
    Then I should see calls at "Before Outage" and "During Outage"
    And the board status should say "Offline, 1 waiting"
    When the browser goes back online
    Then the board status should say "Connected"
    And after a reload I should see calls at "Before Outage" and "During Outage"

  @slow
  Scenario: The board opens from its copy while the database is down
    When I open the quick call modal
    And I log a call with location "Before Outage" and complaint "Dizzy"
    And the board is ready for no connection
    And the database answers 503
    And I reload the board
    Then I should see calls at "Before Outage" and "Before Outage"
    And a notice should say "Working from the copy saved at"
    And the board status should say "Offline"
    And I should still be able to end the event
    When the database answers again
    Then the board status should say "Connected"

  @slow
  Scenario: A page that isn't saved lists the boards that are
    When the board is ready for no connection
    And the browser goes offline
    And I go to "/venues/management"
    Then the no-connection page should list my event
    When I open the event from the no-connection page
    Then the board status should say "Offline"

  @slow
  Scenario: Changes other dispatchers made during an outage arrive after it
    Given another dispatcher has the same event open
    When the browser goes offline
    And the other dispatcher logs a call at "Other Desk"
    And the browser goes back online
    Then I should see calls at "Other Desk" and "Other Desk"

  @slow
  Scenario: Signing out deletes the saved copy
    When the board is ready for no connection
    And I sign out from the board
    Then no event should be saved on this computer

  Scenario: When the browser won't protect the saved event, the board says where to read more
    When this browser refuses to protect storage
    And I ask to protect the saved event
    Then I should be pointed to the page on protecting events
