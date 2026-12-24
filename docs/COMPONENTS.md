# Component Library and Conventions

Where UI components live, how they are named and the patterns used across CrowdCAD's frontend.

## Overview

- Components live under `src/components/`, grouped by role (UI primitives, feature widgets, modals and layout).
- Files are TypeScript React (`.tsx`). Components that use hooks or browser APIs need `'use client'` at the top.

## Directory highlights

- `src/components/ui/`: the shadcn/Radix primitives still in use (`dropdown-menu.tsx`, `resizable.tsx`) plus shared chrome (`loading-screen.tsx`, `codesnippet.tsx`, `map-pan-surface.tsx` and `map-zoom-controls.tsx`). Most UI uses HeroUI directly. Only add a local wrapper around a HeroUI component when several call sites need the same customization.

- `src/components/modals/`: dialogs grouped by feature, named `*modal.tsx`.
  - `modals/auth/loginmodal.tsx`: login flow
  - `modals/event/`: dispatch and event dialogs (`quickcallmodal.tsx`, `addteammodal.tsx`, `bulkimportmodal.tsx`, `transportunitmodal.tsx`, `endeventmodal.tsx`, `exportlogmodal.tsx` and others)
  - `modals/venue/`: venue editing dialogs (`geojsonimport.tsx`, `locationedit.tsx`, `zoneedit.tsx` and `newlayer.tsx`)

- `src/components/dispatch/`: the dispatch board (`src/app/(main)/events/[eventId]/dispatch/page.tsx`, which Lite mode reuses as-is).
  - Left panel: `leftpanellists.tsx` (`TeamList`, `SupervisorList` and `EquipmentList`, rendered by both the desktop sidebar and the mobile tabs), `teamwidget.tsx` (picks the card variant), `teamcard.tsx` and `teamcard-condensed.tsx` (two layouts over the shared pieces in `teamcardparts.tsx`), `equipmentcard.tsx` and `availabilitysurgestrip.tsx`.
  - Toolbars: `dispatchcontrols.tsx` (`CallSortButton`, `CallZoneFilterButton` and `TeamActionButtonGroup`), `paneltab.tsx` (the folder-style Calls, Clinic and Map tabs) and `surgetogglebutton.tsx`.
  - Right panel: `calltracking.tsx` and `clinictracking.tsx` (desktop tables over `trackingtablebase.tsx`), `calltrackingdetails.tsx`, `trackinginsights.tsx` and `venuemaptab.tsx`.
  - Mobile cards: `calltrackingcard.tsx` and `clinictrackingcard.tsx`, sharing `trackingcardparts.tsx` (age and sex with complaint row, notes and log section, timer and `dropdownMotionProps`).
  - Small shared pieces: `statuslabel.tsx`, `callindicatoricons.tsx`, `pendingcallchip.tsx`, `equipmenttypeicon.tsx`, `trackingtextentry.tsx` (notes and log textarea) and `motioncell.tsx` (animated expand and collapse wrapper that stays mounted while collapsed, so child state survives).
  - `clinicwalkupmodal.tsx`: clinic walk-up intake.

- `src/components/event-create/`: event wizard steps (`MetadataSection`, `TeamStaffingSection`, `SupervisorStaffingSection`, `PostsEquipmentSection`, `PostingScheduleSection` and `SurgeCriteriaSection`).

- `src/components/venue-management/`: venue wizard pieces (`LayerControlBar`, marker and area mode toggles, `PendingMarkerDialog`, `PendingZoneDialog`, `VenueMapMarker`, `VenueMapZones` and `EquipmentManagementSection`).

- `src/components/wizard/`: the step shell shared by venue and event creation. See "Wizard step shell" below. `eventReview.ts` holds the review-step summaries and back and next navigation shared by the cloud and Lite event wizards.

- `src/components/profile/`: profile sections and the admin panels (certifications, users, venues).

- `src/components/layout/`: `appnavbar.tsx` (cloud) and `litenavbar.tsx` (Lite mode), both `h-14`. Shared pieces (live clock, theme toggle, mobile account menu, lazy login modal) live in `navbarshared.tsx`. `appshell.tsx` wraps authenticated pages.

- `src/components/devServiceWorkerCleanup.tsx`: clears stale service workers in development.

## Wizard step shell

`src/components/wizard/` (`WizardShell` and `StepProgress`) is the config-driven step flow used by venue creation (`src/app/(main)/venues/management/page.client.tsx`) and event creation (`src/app/(main)/events/[eventId]/create/page.tsx`). It renders a dot-line-dot progress indicator above the current step and handles non-linear navigation (clicking a completed step's dot jumps to it), focus management on step change and ARIA labeling.

The shell owns no form data. Its only navigation rule is that a step must be reachable before you can click into it. The calling page decides what each step contains, whether it is optional and what "Continue" does.

To add a step, add one entry to the page's `steps` array:

```tsx
import { WizardShell, type WizardStep } from '@/components/wizard';

const [currentStepId, setCurrentStepId] = useState('basics');

const steps: WizardStep[] = [
  { id: 'basics', label: 'Basics', component: basicsStepContent, isComplete: hasName },
  { id: 'newstep', label: 'New Step', component: newStepContent, isComplete: true },
  // ...
];

<WizardShell
  steps={steps}
  currentStepId={currentStepId}
  onStepChange={setCurrentStepId}
/>
```

- `component` is JSX the page already built from its own state. `WizardShell` inserts whichever step matches `currentStepId` and never inspects it.
- `isComplete` is a boolean the page computes (for example `!!eventData.name.trim()`). It controls whether that step's dot is clickable. Use `true` for a step with no requirements.
- `WizardShell` renders no Back, Continue or Save buttons. Each page renders its own footer below `<WizardShell />` and calls `onStepChange` to move between steps.
- When a wizard sits in a fixed-width column (such as event creation's left panel), check it in the browser at that width. `StepProgress` wraps labels onto two lines, and six or more steps still need room.
- Accessibility is handled by the shell. Each dot has an `aria-label` with its name and state (`"Basics: completed"`), the current dot has `aria-current="step"`, disabled dots are unreachable by keyboard and focus moves to the new step's content on every step change.

## Styling and design tokens

- Style with Tailwind. Use `cn()` from `src/lib/utils.ts` (built on `clsx` and `tailwind-merge`) for conditional classes.
- Follow existing token and utility patterns to keep the visuals consistent.
- Dispatch status colors come from `src/lib/statusColors.ts`, backed by `src/lib/colorTokens.js`.
- Give section components explicit local prop types. Avoid threading untyped page state through several layers.

## Text inputs: no inner focus ring

`src/app/globals.css` removes both rings below for every HeroUI field (the `[data-slot="input-wrapper"]` and `[data-slot="input"]` rules), so new fields are covered without anything extra. Root's own `globals.css` carries the same rule. Keep it when editing either file.

HeroUI's `Input`, `Textarea` and `Autocomplete` can show two rings inside the field: the browser's outline on the inner `<input>`, and HeroUI's blue ring on the wrapper, which appears on keyboard focus and on `autoFocus`. They keep coming back on new fields, so every free-text or search field removes both, on the `input` and `inputWrapper` slots:

```tsx
const inputClassNames = {
  inputWrapper: 'group-data-[focus-visible=true]:ring-0 group-data-[focus-visible=true]:ring-offset-0',
  input: 'outline-none focus:outline-none data-[focus=true]:outline-none focus:ring-0 focus-visible:ring-0',
};

<Input classNames={inputClassNames} />
<Autocomplete inputProps={{ classNames: inputClassNames }} />
```

- Merge it into the field's existing `classNames` (label, wrapper and so on) rather than replacing them. Examples: the dispatch map's location search (`venuemaptab.tsx`), event creation's `selectClassNames`, the Add Call modal (`quickcallmodal.tsx`, `input` slot).
- Check it with keyboard focus (Tab into the field) or an `autoFocus` field, not only a mouse click: a click doesn't show the wrapper ring.
- Keep focus visible: this removes only the duplicate inner ring, not the wrapper's focus styling.

## Stepping through map layers

The previous and next chevrons beside a map layer's name are `LayerStepButton` (`src/components/ui/layer-step-button.tsx`): the icon is the button, with no box around it.

## Right chevrons, never right arrows

Anything that points forward uses `ChevronRight` from `@/components/ui/icons`: Continue, links like "Try it", "a to b" pairs (a device and its team), menu rows that open more. Never `ArrowRight` or a typed "→". In a plain string where an icon can't go, such as a toast, use "›".

## Dropdown chevrons and modal close buttons: no press animation

HeroUI's press feedback (ripple, press scale, hover and press background) is off for two buttons everywhere in the app. A dropdown's chevron only flips when it opens, and a modal's X closes it with no animation. Both settings live in `src/lib/heroStatic.ts`, and lint (`no-restricted-syntax` in `eslint.config.mjs`) fails a component that leaves them out:

```tsx
import { STATIC_CLOSE_BUTTON_CLASS, staticSelectorButtonProps } from '@/lib/heroStatic';

<Autocomplete selectorButtonProps={staticSelectorButtonProps} />

// A modal either has no X (the app's usual choice; close with its footer buttons)...
<Modal hideCloseButton />
// ...or keeps a static one.
<Modal classNames={{ closeButton: STATIC_CLOSE_BUTTON_CLASS }} />
```

HeroUI gives neither button a stable `data-slot`, so a global CSS rule can't target them reliably (unlike the focus-ring rule above). A modal without an X needs a Cancel or Close button in its footer on every step.

## Picking from a list, and undoing a choice

The same choice looks and works the same on every page:

- **Choosing one or more of a known list uses HeroUI**: `Select` for a short list (multiple with `selectionMode="multiple"`), `Autocomplete` when typing narrows a long one, and `Dropdown` for a menu of actions. Never a native `<select>`, which can't take the app's look in either UI style. A row in a list can carry small icons after its name for what it already has, such as a team's equipment.
- **A shortcut that picks several rows at once goes at the top of the list**, above the options, as one row (for example, every team without an item). It selects; the form's own button still does the action.
- **Option rows have no color swatches.** A status's color shows on the current value (the field or pill), and its check mark in a menu takes that color.
- **Chief complaints go through `ChiefComplaintField`** (`src/components/ui/ChiefComplaintField.tsx`). It is free text, or the organization's categories when an admin set it so, ranked by `suggestComplaintCategories`. Don't add a bare chief complaint `Input`.
- **Undo is one button**: the state, then the undo icon (`Undo2`), with no separator. For example, "Set ↶" in the summary's complaint review. Its tooltip and `aria-label` say what it goes back to.

## Third-party UI libraries

- HeroUI for higher-level components
- Icons from `@/components/ui/icons`: lucide-react's icons under the same names, each with a sharp compact-mode glyph that `src/styles/ui-style.css` swaps in under `data-ui="condensed"`. Don't import `lucide-react` directly (ESLint flags it).

## Accessibility

- Use semantic HTML (buttons, labels, fieldsets) and add `aria-*` attributes where needed.
- Manage focus in dialogs and support keyboard interaction in interactive widgets.
- We aim for WCAG 2.2 AA. An icon-only button needs an `aria-label`, and one with visible text shouldn't have a different one.
- Text on `bg-accent` is `text-accent-foreground`, on a solid status colour `text-status-on-*`. Faint text is `text-surface-faint`, not a lower opacity.
- `accent` follows the theme for text, lines and fills, so don't write its hex. Light mode's fields are white with the same line as everything else (`globals.css`): give a field HeroUI's default background and it gets both.
- A section that opens inside a panel uses `Collapse` or `Disclosure` from `ui/collapse.tsx`, so it slides and respects reduced motion.
- Something you can click has to be a real button. If a whole card opens on click, give it an `ExpandButton` too.
- Colour is never the only sign of something: add a word, letter or icon.
- Anything placed by clicking a map also needs the keyboard. On an image, put `ImageCrosshair` (`src/components/geo/Crosshair.tsx`) inside the element that wraps it. `BasemapView` has its own crosshair whenever `onMapClick` is set. Pass `task` or `placingTask` so starting the next thing puts focus back on the map.
- Anything you can drag needs a button that does the same, like a location's Move button.

## Adding a component

1. Create it in the matching folder under `src/components`.
2. Add `'use client'` if it uses state, effects or browser APIs.
3. Exercise it on a temporary page or in the running app.
4. Add E2E coverage under `tests/e2e/` where it affects a user workflow.
5. Export it as the default export.

## Example modal

```tsx
'use client';

import { Modal, ModalBody, ModalContent, ModalHeader } from '@heroui/react';

export default function ExampleModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <ModalContent>
        <ModalHeader>Example</ModalHeader>
        <ModalBody>Example modal content</ModalBody>
      </ModalContent>
    </Modal>
  );
}
```

## Tips

- Keep components small and compose them.
- **Never declare a component inside another component's body** (`const Foo = () => <.../>` inside a page, then `<Foo />`). React sees a new component type on every render and remounts it. On the dispatch page that happens on every data snapshot, which closes open dropdowns and drops local state. Declare it at module scope and pass props, or call a plain render function as `{renderFoo()}`.
- When two variants (desktop and mobile, cloud and Lite, normal and condensed) need the same control or logic, move it into a shared `*parts.tsx` or `*shared.tsx` module next to them. Copies drift. See `teamcardparts.tsx`, `trackingcardparts.tsx` and `navbarshared.tsx`.
- Put pure data helpers (sorting, formatting, parsing, CSV) in `src/lib/` as plain functions.
- Reuse primitives, map controls and viewport wrappers from `src/components/ui` before writing page-specific versions.
- Reuse `trackingtablebase.tsx`, `trackingtextentry.tsx` and `motioncell.tsx` before adding table or entry logic inside call or clinic cards.
- Name new modals `*modal.tsx`.

## Where to find examples

- Wizard: `src/components/wizard/WizardShell.tsx` and `StepProgress.tsx`
- Modal: `src/components/modals/event/venuemapmodal.tsx`
- Dispatch cards: `teamcard.tsx`, `calltrackingcard.tsx` and `clinictrackingcard.tsx` in `src/components/dispatch/`
- Shared dispatch primitives: `trackingtablebase.tsx`, `trackingtextentry.tsx` and `teamcardparts.tsx`
- UI primitives: `src/components/ui/dropdown-menu.tsx` and `map-zoom-controls.tsx`
