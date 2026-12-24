/**
 * The browser tab's title for each page (WCAG 2.4.2), most specific first. The pages are client components, so
 * they can't export metadata; PageTitle (components/layout/pagetitle.tsx) sets this instead. Pages that set their
 * own title (metadata in a server page) are left out.
 */
const TITLES: [RegExp, string][] = [
  [/^\/lite\/create/, 'Event setup · Lite'],
  [/^\/lite\/events\/[^/]+\/dispatch/, 'Dispatch · Lite'],
  [/^\/events\/[^/]+\/create/, 'Event setup'],
  [/^\/events\/[^/]+\/dispatch/, 'Dispatch'],
  [/^\/events\/[^/]+\/summary/, 'Event summary'],
  [/^\/events\/[^/]+\/scheduled/, 'Scheduled event'],
  [/^\/venues\/management/, 'Venue setup'],
  [/^\/venues\/overview/, 'Venue'],
  [/^\/venues/, 'Venues'],
  [/^\/calendar/, 'Calendar'],
  [/^\/roster/, 'Roster'],
  [/^\/profile/, 'Profile'],
  [/^\/settings/, 'Settings'],
  [/^\/reset-password/, 'Password reset'],
  [/^\/training\/[^/]+/, 'Training module'],
];

/** The page's title with the product's name, or null for a page that has its own. */
export function pageTitle(pathname: string): string | null {
  const hit = TITLES.find(([re]) => re.test(pathname));
  return hit ? `${hit[1]} | CrowdCAD` : null;
}
