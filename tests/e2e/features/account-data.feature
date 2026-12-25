# PocketBase only: its accounts are made straight in the test PocketBase (helpers/pocketbase-user.ts).
@public @pocketbase-only
Feature: Exporting and deleting your own data
  Accounts of their own on PocketBase, because one of them is deleted.

  Scenario: A wrong password doesn't delete the account, the right one does
    Given I sign in as a new member
    When I try to delete my account with the password "not-my-password"
    Then I am told the password is wrong and my account is still there
    When I delete my account with my own password
    Then my account is gone

  Scenario: Changing my password keeps me signed in
    Given I sign in as a new member
    When I change my password
    Then I should still be signed in after a reload

  Scenario: Export Data holds the events and venues I own
    Given I sign in as a new member
    And I own an event and a venue
    When I export my data
    Then the file has the event's full record and the venue

  Scenario: Retention settings show straight away and clear an ended event
    Given I sign in as a new admin
    And I own an event that ended 4000 days ago
    When I delete ended events older than 3650 days
    Then that event is gone

  Scenario: An admin downloads all records, and clearing them needs the right password
    Given I sign in as a new admin
    And I own an event and a venue
    When I download all records
    Then the file has everyone's events, the venues and the accounts
    When I start clearing all data with a wrong password
    Then nothing is cleared

  Scenario: Only an admin can clear all data
    Given I sign in as a new member
    When I ask the server to clear all data
    Then the server refuses
