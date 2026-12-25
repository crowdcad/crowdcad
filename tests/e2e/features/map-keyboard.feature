@authenticated
Feature: Map editing from the keyboard

  Scenario: A location is placed, named and moved with the keyboard alone
    Given I navigate to "/venues/management"
    And I fill the venue name with "Keyboard Venue"
    And I go to the "Map" venue step
    And I upload the venue map image "stage.png"
    When I start "Add Markers" from the keyboard
    And I press "ArrowRight" 5 times and "Enter" on the image map
    And I type the marker name "Gate K" and press Enter
    Then the image map should have keyboard focus
    When I go to the "Locations" venue step
    And I move "Gate K" with "ArrowDown" pressed 10 times
    Then the marker "Gate K" should be at 50% across and 70% down
    And the "Gate K" move button should have focus

  Scenario: An area is drawn with the keyboard alone
    Given I navigate to "/venues/management"
    And I fill the venue name with "Keyboard Zone Venue"
    And I go to the "Map" venue step
    And I upload the venue map image "stage.png"
    When I start "Add Area" from the keyboard
    And I press "ArrowRight" 5 times and "Enter" on the image map
    And I press "ArrowDown" 8 times and "Enter" on the image map
    And I press "ArrowLeft" 9 times and "Enter" on the image map
    And I press the "f" key
    And I name the area "Keyboard area"
    And I go to the "Locations" venue step
    Then I should see the area "Keyboard area" in the areas list

  Scenario: A Lite event's live map is outlined with the keyboard alone
    Given I navigate to "/lite/create"
    When I open the Lite map step for "Keyboard Lite"
    And I press "ArrowRight" 2 times and "Enter" on the live map
    And I press "ArrowDown" 2 times and "Enter" on the live map
    And I press "ArrowLeft" 3 times and "Enter" on the live map
    And I press the finish area button from the keyboard
    Then I should see the text "Area complete with 3 points."

  Scenario: Going back to the first point finishes a live map's area
    Given I navigate to "/lite/create"
    When I open the Lite map step for "Keyboard Return"
    And I press "ArrowRight" 2 times and "Enter" on the live map
    And I press "ArrowDown" 2 times and "Enter" on the live map
    And I press "ArrowLeft" 3 times and "Enter" on the live map
    And I press "ArrowUp" 2 times and "ArrowRight" on the live map
    And I press "ArrowRight" 2 times and "Enter" on the live map
    Then I should see the text "Area complete with 3 points."

  Scenario: An area can be finished while the street map can't load
    # The points and the first one's open circle have to show without it.
    Given the map service stops answering
    And I navigate to "/lite/create"
    When I open the Lite map step for "Keyboard Offline"
    And I press "ArrowRight" 2 times and "Enter" on the live map
    And I press "ArrowDown" 2 times and "Enter" on the live map
    And I press "ArrowLeft" 3 times and "Enter" on the live map
    And I press "ArrowUp" 2 times and "ArrowRight" on the live map
    And I press "ArrowRight" 2 times and "Enter" on the live map
    Then I should see the text "Area complete with 3 points."
