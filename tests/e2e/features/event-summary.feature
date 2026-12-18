@authenticated
Feature: Event summary page
  Tests for the event summary at /events/[id]/summary

  Background:
    Given I have ended an event and am on the summary page

  Scenario: Summary page renders heading and its export
    Then I should see the text "Event Summary:"
    And I should see a "Export" button

  Scenario: Staff Logs and Call Logs sections are displayed and can be toggled
    Then I should see the text "Staff Logs"
    And I should see the text "Call Logs"
    When I click the staff logs show button
    Then I should see staff log entries
    When I click the call logs show button
    Then I should see call log entries

  Scenario: The call log exports as a CSV
    When I open the summary's export on "Call log"
    Then downloading should give a file ending "_Summary.csv"

  Scenario: The anonymized call log leaves out notes and team names
    When I open the summary's export on "Call log"
    And I turn on Anonymize
    Then downloading should give a file matching "_Log_"

  Scenario: Attendance gives calls per 1,000 attendees and is kept
    When I enter an attendance of "2000"
    Then calls per 1,000 attendees should show "0.50"
    And after a reload calls per 1,000 attendees should show "0.50"

  Scenario: A chief complaint's category can be set in review and is kept
    When I open the chief complaint review
    And I set the category of "Test Complaint" to "Injury"
    Then the review should show "Test Complaint" as set to "Injury"
    And after a reload the review should show "Test Complaint" as set to "Injury"
