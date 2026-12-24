@authenticated
Feature: Locations on the event's map

  Scenario: Places show by kind and hide by kind, and the log uses the status's current name
    Given I have an event on the map image "stage.png" with the places "North Restrooms, Elevator B, Water Refill, Main Stage, Food Court, Lawn"
    When I open the map tab
    Then the map should show the place "North Restrooms"
    When I hide "Restrooms" with the map's layers menu
    Then the map should not show the place "North Restrooms"
    And the map should show the place "Elevator B"
    When I search the map for "North Restrooms"
    Then the map should show the place "North Restrooms"
    When I open the add team modal
    And I create a team named "Care" with a member "Ann Ray" certified as "CPR"
    And I set team "Care" card status to "Available"
    And I set team "Care" card status to "Unavailable"
    And I switch to the "Log" section
    Then the event log should say "Care set to Unavailable"
    And the page title should be "Dispatch | CrowdCAD"
