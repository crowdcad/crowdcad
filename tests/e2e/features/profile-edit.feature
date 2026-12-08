@authenticated
Feature: Profile edit
  Tests for editing the profile in place on /profile.

  Background:
    Given I navigate to "/profile"
    And the profile page is loaded
    When I click the "Edit Profile" button

  Scenario: Edit profile renders form fields
    Then I should see the heading "Edit Profile"
    And I should see the "Your full name" placeholder
    And I should see the "+1 555 555 5555" placeholder

  Scenario: Save and Cancel buttons are visible
    Then I should see a "Save Changes" button
    And I should see a "Cancel" button

  Scenario: Cancel closes the editor
    When I click the "Cancel" button
    Then I should not see the "Your full name" placeholder
    And the URL should be "/profile"

  Scenario: Display name can be updated
    When I fill the "Your full name" placeholder with "E2E Test User"
    And I click the "Save Changes" button
    Then I should not see the "Your full name" placeholder
    And I should see the text "E2E Test User"

  Scenario: Phone number help is a tooltip, not a description
    Then I should not see the text "Phone numbers are saved to your profile document."

  Scenario: The old edit page opens the editor
    Given I navigate to "/profile/edit"
    Then the URL should be "/profile"
    And I should see the heading "Edit Profile"
