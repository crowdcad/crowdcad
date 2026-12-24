@authenticated
Feature: Maps that work with no internet
  Street maps are saved from venue setup or the board's status; the map service is a stand-in, so nothing is fetched
  from the real one.

  @slow
  Scenario: Venue setup saves the street maps, and the board shows them offline
    Given the map service answers
    When I set up a venue drawn on the real map with offline maps on
    And I open an event there
    Then the board status should list "Street maps saved"
    When the board is ready for no connection
    And the map service stops answering
    And the browser goes offline
    And I reload the board
    And I open the board's map
    Then the street map should load

  @slow
  Scenario: Another computer is asked to save the maps
    Given the map service answers
    When I set up a venue drawn on the real map with offline maps on
    And I open an event there
    And this computer has no saved maps
    Then the board status should say "Save offline maps"
    When the map service stops answering
    And I open the board's map
    Then the street map should be unavailable
    When the map service answers
    And I save the street maps from the board status
    Then the board status should say "Connected"

  Scenario: A venue with no place on the real map can't save street maps
    Given I navigate to "/venues/management"
    And I fill the venue name with "Image Only"
    And I go to the "Review" venue step
    Then the offline maps switch should be off and explain what's missing

  @slow
  Scenario: A venue's own map image shows offline
    When I set up a venue with the map image "stage.png"
    And I open an event there
    Then the board status should list "Venue map images saved"
    When the board is ready for no connection
    And the browser goes offline
    And I reload the board
    And I open the board's map
    Then the venue's map image should show
