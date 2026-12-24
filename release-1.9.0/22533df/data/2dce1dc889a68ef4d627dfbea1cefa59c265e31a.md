# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/e2e/features/clinic-operations.feature.spec.js >> Clinic operations on the dispatch board >> Clinic outcome can be set to AMA
- Location: .features-gen/tests/e2e/features/clinic-operations.feature.spec.js:51:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('AMA')
Expected: visible
Error: strict mode violation: getByText('AMA') resolved to 2 elements:
    1) <tr>…</tr> aka getByRole('row', { name: 'Call # Chief Complaint A/S' })
    2) <span>AMA</span> aka getByTestId('clinic-status-1')

Call log:
  - Expect "toBeVisible" getByText('AMA') with timeout 10000ms
  - waiting for getByText('AMA')

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e2]:
    - log [ref=e3]:
      - generic [ref=e4]: 1 option available.
      - generic [ref=e5]: 0 options available.
    - log
  - generic [ref=e6]:
    - button "Skip to content" [ref=e7] [cursor=pointer]
    - navigation [ref=e8]:
      - generic [ref=e10]:
        - generic [ref=e11]:
          - generic [ref=e12]:
            - button "CrowdCAD home" [ref=e13] [cursor=pointer]
            - generic [ref=e25]: 06:31:11
          - generic "Test Event 1798093867345-a9y4so" [ref=e27]
          - list [ref=e28]:
            - listitem [ref=e29]:
              - button "Posting Schedule" [ref=e30] [cursor=pointer]
            - listitem [ref=e31]:
              - button "Event Summary" [ref=e32] [cursor=pointer]
            - listitem [ref=e33]:
              - button "End Event" [ref=e34] [cursor=pointer]
            - listitem [ref=e35]:
              - button "Exit to venues" [ref=e36] [cursor=pointer]
        - list [ref=e39]:
          - listitem [ref=e40]:
            - listitem [ref=e41]:
              - 'button "Status: Connected" [ref=e42] [cursor=pointer]':
                - generic [ref=e45]: Connected
          - listitem [ref=e46]:
            - button "Help" [ref=e47] [cursor=pointer]
          - listitem [ref=e53]:
            - button "Open profile menu" [ref=e54] [cursor=pointer]
    - generic [ref=e59]:
      - region "Notifications Alt+T":
        - alert [ref=e61] [cursor=pointer]:
          - text: Surge limit reached (100%)
          - button "close" [ref=e65]
          - progressbar "notification timer" [ref=e70]
      - main [ref=e71]:
        - heading "Test Event 1798093867345-a9y4so" [level=1] [ref=e72]
        - status
        - generic [ref=e75]:
          - generic [ref=e77]:
            - generic [ref=e78]:
              - generic [ref=e79]:
                - combobox [ref=e82]
                - button "Teams Select section" [ref=e84] [cursor=pointer]:
                  - generic [ref=e85]: Teams
              - generic [ref=e90]:
                - button "Add Team or Supervisor" [ref=e92] [cursor=pointer]
                - button "Update all posts" [ref=e97] [cursor=pointer]
                - button "Sort teams" [ref=e103] [cursor=pointer]
            - generic [ref=e109]:
              - generic [ref=e110]:
                - generic "0 Available" [ref=e111]: "0"
                - generic "1 Unavailable/Clinic" [ref=e113]: "1"
                - generic "0 On Calls" [ref=e115]: "0"
              - generic [ref=e118]:
                - text: 0%
                - generic [ref=e119]: On Calls
            - group "ClinicTeam3" [ref=e138]:
              - generic [ref=e139] [cursor=pointer]:
                - generic [ref=e140]: ClinicTeam3
                - generic [ref=e143]:
                  - button "ClinicTeam3 details" [ref=e144]
                  - generic [ref=e148]: 00:00
                  - button "Team actions" [ref=e150]
              - generic [ref=e156]:
                - generic [ref=e157]:
                  - generic [ref=e159]:
                    - combobox [ref=e162]
                    - button "In Clinic Status" [ref=e164] [cursor=pointer]:
                      - generic [ref=e165]: In Clinic
                  - generic [ref=e176]:
                    - button "View on map" [disabled] [ref=e177]
                    - combobox "Location" [ref=e181]: Clinic
                    - generic [ref=e182]:
                      - button "Clear"
                      - button "Show suggestions" [ref=e183] [cursor=pointer]
                - generic [aria-hidden] [ref=e187]:
                  - generic [ref=e188]: Team
                  - generic [ref=e189]: Carl Test [CPR]
                  - generic [ref=e191]: Activity Log
                  - textbox [ref=e195]:
                    - /placeholder: No log entries
                    - text: "0631 - Team created 0631 - responding to call #1"
          - separator [ref=e196]
          - generic [ref=e199]:
            - generic [ref=e200]:
              - generic [ref=e201]:
                - button "Calls (0)" [ref=e202] [cursor=pointer]
                - button "Clinic (0)" [pressed] [ref=e203] [cursor=pointer]
              - generic [ref=e204]:
                - 'button "Surge: 00:01" [pressed] [ref=e205] [cursor=pointer]':
                  - text: "Surge:"
                  - generic [ref=e206]: 00:01
                - 'button "Full screen: Clinic" [ref=e208] [cursor=pointer]'
            - generic [ref=e215]:
              - generic [ref=e217]:
                - generic [ref=e218]:
                  - generic [ref=e219]:
                    - generic [ref=e220]: "Total Patients:"
                    - generic [ref=e221]: "1"
                  - generic [ref=e222]:
                    - generic [ref=e223]: "In Clinic:"
                    - generic [ref=e224]: "0"
                  - generic [ref=e225]:
                    - generic [ref=e226]: "Transferred to:"
                    - generic [ref=e227]: "0"
                  - generic [ref=e228]:
                    - generic [ref=e229]: "Pending:"
                    - generic [ref=e230]: "0"
                - button "Add Patient" [ref=e233] [cursor=pointer]
              - generic [ref=e236]:
                - table [ref=e238]:
                  - rowgroup [ref=e247]:
                    - row [ref=e248]:
                      - 'columnheader "Call #" [ref=e249]'
                      - columnheader "Chief Complaint" [ref=e250]
                      - columnheader "A/S" [ref=e251]
                      - columnheader "Location" [ref=e252]
                      - columnheader "Status" [ref=e253]
                      - columnheader "Team" [ref=e254]
                      - columnheader "Actions" [ref=e255]
                  - rowgroup [ref=e257]:
                    - row [ref=e258] [cursor=pointer]:
                      - cell [ref=e259]:
                        - button "Call 1" [ref=e263]:
                          - generic [ref=e264]: Call
                          - text: "1"
                      - cell [ref=e265]:
                        - 'button "Chief Complaint: Nausea" [ref=e269]':
                          - generic [ref=e270]: "Chief Complaint:"
                          - generic [ref=e271]: Nausea
                      - cell [ref=e272]:
                        - 'button "A/S: Edit" [ref=e276]':
                          - generic [ref=e277]: "A/S:"
                          - generic [ref=e278]: Edit
                      - cell [ref=e279]:
                        - 'button "Location: Gate A" [ref=e283]':
                          - generic [ref=e284]: "Location:"
                          - generic [ref=e285]: Gate A
                      - cell [ref=e286]:
                        - generic [ref=e290]:
                          - button "AMA" [disabled]
                          - button "Reopen Call" [ref=e291]
                      - cell "ClinicTeam3" [ref=e296]
                      - cell [ref=e300]:
                        - button "Call actions" [ref=e304]
                - button "Hide Resolved Clinic Calls" [active] [ref=e312] [cursor=pointer]
  - alert [ref=e313]: Dispatch | CrowdCAD
```

# Test source

```ts
  1   | import { createBdd } from 'playwright-bdd';
  2   | import { expect } from '@playwright/test';
  3   | import { test } from '../fixtures';
  4   | import { NAV_TIMEOUT } from '../timeouts';
  5   | 
  6   | const { Given, When, Then } = createBdd(test);
  7   | 
  8   | Given('I am on the landing page', async ({ page }) => {
  9   |   await page.goto('/');
  10  | });
  11  | 
  12  | Given('I am on the venue selection page', async ({ page }) => {
  13  |   await page.goto('/venues/selection');
  14  | });
  15  | 
  16  | Given('I navigate to {string}', async ({ page }, url: string) => {
  17  |   await page.goto(url);
  18  | });
  19  | 
  20  | Then('the focused element should be labeled {string}', async ({ page }, label: string) => {
  21  |   const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  22  |   expect(focusedLabel).toBe(label);
  23  | });
  24  | 
  25  | When('I click the {string} button', async ({ page }, name: string) => {
  26  |   await page.getByRole('button', { name }).first().click();
  27  | });
  28  | 
  29  | When('I click the {string} link', async ({ page }, name: string) => {
  30  |   await page.getByRole('link', { name }).click();
  31  | });
  32  | 
  33  | // The home page has its own links (e.g. Venues on the right rail) with the navbar's names.
  34  | When('I click the {string} link in the navbar', async ({ page }, name: string) => {
  35  |   await page.locator('header').getByRole('link', { name, exact: true }).click();
  36  | });
  37  | 
  38  | When('I click the {string} tab', async ({ page }, name: string) => {
  39  |   await page.getByRole('tab', { name }).click();
  40  | });
  41  | 
  42  | When('I click the {string} menu item', async ({ page }, name: string) => {
  43  |   await page.getByRole('menuitem', { name }).click();
  44  | });
  45  | 
  46  | Then('the URL should be {string}', async ({ page }, url: string) => {
  47  |   await expect(page).toHaveURL(url);
  48  | });
  49  | 
  50  | Then('the URL should contain {string}', async ({ page }, segment: string) => {
  51  |   await page.waitForURL(new RegExp(segment.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)), { timeout: NAV_TIMEOUT });
  52  | });
  53  | 
  54  | Then('the page title should be {string}', async ({ page }, title: string) => {
  55  |   await expect(page).toHaveTitle(title);
  56  | });
  57  | 
  58  | Then('I should see the heading {string}', async ({ page }, name: string) => {
  59  |   await expect(page.getByRole('heading', { name })).toBeVisible();
  60  | });
  61  | 
  62  | Then('I should see a {string} button', async ({ page }, name: string) => {
  63  |   await expect(page.getByRole('button', { name }).first()).toBeVisible();
  64  | });
  65  | 
  66  | Then('I should see an {string} button', async ({ page }, name: string) => {
  67  |   await expect(page.getByRole('button', { name })).toBeVisible();
  68  | });
  69  | 
  70  | Then('I should see a {string} link', async ({ page }, name: string) => {
  71  |   await expect(page.getByRole('link', { name })).toBeVisible();
  72  | });
  73  | 
  74  | Then('I should see the {string} tab', async ({ page }, name: string) => {
  75  |   await expect(page.getByRole('tab', { name })).toBeVisible();
  76  | });
  77  | 
  78  | Then('I should see the text {string}', async ({ page }, text: string) => {
> 79  |   await expect(page.getByText(text)).toBeVisible();
      |                                      ^ Error: expect(locator).toBeVisible() failed
  80  | });
  81  | 
  82  | Then('I should see the logged in user email', async ({ page }) => {
  83  |   const email = process.env.E2E_TEST_EMAIL;
  84  |   if (!email) throw new Error('E2E_TEST_EMAIL is not set');
  85  |   await expect(page.getByText(email)).toBeVisible();
  86  | });
  87  | 
  88  | Then('I should not see a {string} button', async ({ page }, name: string) => {
  89  |   await expect(page.getByRole('button', { name })).not.toBeVisible();
  90  | });
  91  | 
  92  | Then('I should not see a {string} link', async ({ page }, name: string) => {
  93  |   await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
  94  | });
  95  | 
  96  | Then('I should see the {string} placeholder', async ({ page }, placeholder: string) => {
  97  |   await expect(page.getByPlaceholder(placeholder)).toBeVisible();
  98  | });
  99  | 
  100 | Then('I should not see the {string} placeholder', async ({ page }, placeholder: string) => {
  101 |   await expect(page.getByPlaceholder(placeholder)).toHaveCount(0);
  102 | });
  103 | 
  104 | Then('I should see a link {string}', async ({ page }, name: string) => {
  105 |   await expect(page.getByRole('link', { name })).toBeVisible();
  106 | });
  107 | 
  108 | Then('I should not see the text {string}', async ({ page }, text: string) => {
  109 |   await expect(page.getByText(text)).not.toBeVisible();
  110 | });
  111 | 
  112 | When('I fill the {string} placeholder with {string}', async ({ page }, placeholder: string, value: string) => {
  113 |   await page.getByPlaceholder(placeholder).fill(value);
  114 | });
  115 | 
```