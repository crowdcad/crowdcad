# PocketBase only: Firebase's emulator has no authenticator apps.
@public @pocketbase-only
Feature: Two-step sign-in with an authenticator app
  Accounts of their own on PocketBase, signed in by hand. Firebase's emulator has no authenticator apps.

  Scenario: Setting up an app, then signing in with a code and with a recovery code
    Given I sign in as a new member
    When I set up an authenticator app in my profile
    Then I am given 10 recovery codes to save
    When I sign out and back in with my password
    Then I am asked for a code
    When I enter the code from my authenticator app
    Then I am signed in
    When I sign out and back in with my password
    And I enter one of my recovery codes
    Then I am signed in

  Scenario: An admin helps someone who forgot their password
    Given I sign in as a new admin
    When I make a password reset link for a member
    Then the member can choose a new password with it

  Scenario: Forgot password on a server that sends no email
    Given I am on the landing page
    When I click the "Sign In" button
    And I click the "Forgot password?" button in the modal
    Then I should see the modal text "Ask one of your administrators"
