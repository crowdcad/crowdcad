@authenticated
Feature: Main navigation
  Navigation smoke tests for authenticated users.

  Background:
    Given I am on the venue selection page

  Scenario: Navbar contains Home and Venues links
    Then I should see a "Home" link
    And I should see a "Venues" link

  Scenario: Home link navigates to the landing page
    When I click the "Home" link
    Then the URL should be "/"
    And I should see the heading "Running now"

  Scenario: Venues link navigates to venue selection
    Given I navigate to "/"
    When I click the "Venues" link in the navbar
    Then the URL should be "/venues/selection"

  Scenario: Profile page loads for authenticated user
    Given I navigate to "/profile"
    Then I should see the heading "Security"

  Scenario: Authenticated landing page shows Set up an event
    Given I navigate to "/"
    Then I should see a "Set up an event" button
    And I should not see a "Sign In" button
    When I click the "Set up an event" button
    Then the URL should be "/venues/selection"
