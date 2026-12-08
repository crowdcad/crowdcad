@authenticated
Feature: Event summary page
  Tests for the event summary at /events/[id]/summary

  Background:
    Given I have ended an event and am on the summary page

  Scenario: Summary page renders heading and stat cards
    Then I should see the text "Event Summary:"
    And I should see the text "Total Calls"
    And I should see the text "Delivered to Clinic"
    And I should see the text "Transports"
    And I should see a "Export Logs" button

  Scenario: Staff Logs and Call Logs sections are displayed and can be toggled
    Then I should see the text "Staff Logs"
    And I should see the text "Call Logs"
    When I click the staff logs show button
    Then I should see staff log entries
    When I click the call logs show button
    Then I should see call log entries

  Scenario: Export Logs triggers a CSV download
    Then clicking "Export Logs" should trigger a CSV download

  Scenario: Attendance gives calls per 1,000 attendees and is kept
    When I enter an attendance of "2000"
    Then calls per 1,000 attendees should show "0.5"
    And after a reload calls per 1,000 attendees should show "0.5"

  Scenario: A chief complaint's category can be set in review and is kept
    When I open the chief complaint review
    And I set the category of "Test Complaint" to "Injury"
    Then the review should show "Test Complaint" as set to "Injury"
    And after a reload the review should show "Test Complaint" as set to "Injury"
