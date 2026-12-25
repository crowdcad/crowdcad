# PocketBase only: Firebase sends its own emails, so there is nothing to set up in the app.
@public @pocketbase-only
Feature: Outgoing email and confirmed addresses
  Settings > Email on PocketBase, against a small mail server the test runs itself.

  Scenario: An admin approves someone's address
    Given I sign in as a new admin
    When I open the member in Settings
    Then their address is not confirmed, and I can approve it

  Scenario: Turning email on, from a wrong key to a sent test
    Given I sign in as a new admin
    And a mail server is running
    When I set up email with the key "wrong-key"
    Then the mail server's refusal is shown and email stays off
    When I set up email with the key "right-key"
    Then email is on and the test message arrived
    When I turn email off again
    Then email is off

  Scenario: Signing out everywhere
    Given I sign in as a new member
    When I sign out everywhere from my profile
    Then my old session no longer works

  Scenario: A confirmation link that no longer works
    Given I navigate to "/verify-email#token=not-a-real-token"
    When I click the "Confirm" button
    Then I should see the heading "Invalid Link"
