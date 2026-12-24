'use client';

// Pieces shared by AppNavbar (cloud) and LiteNavbar (Lite mode).

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, NavbarContent, NavbarItem, NavbarMenuItem, NavbarMenuToggle } from '@heroui/react';
import { LogOut, Menu, Settings, UserRound } from '@/components/ui/icons';
import { Segmented } from '@/components/settings/blocks';
import { THEME_OPTIONS, useThemePref } from '@/lib/theme';
import { CrowdcadIcon, CrowdcadLockup } from '@/components/brand/brandlogo';

export const LoginModalLazy = dynamic(() => import('@/components/modals/auth/loginmodal'), { ssr: false });

export type LoginMode = 'login' | 'signup';

/**
 * A navbar link off the dispatch screen, as on the website: uppercase and tracked, the open page underlined in the
 * text colour along the bar's bottom edge.
 */
export function navLinkClass(active: boolean) {
  return `inline-flex h-14 items-center px-3 text-[14.5px] font-semibold uppercase leading-none tracking-[0.05em] transition-colors ${
    active ? 'text-surface-light shadow-[inset_0_-2px_0_currentColor]' : 'text-surface-light/75 hover:text-surface-light'
  }`;
}

/** The navbar's icon buttons (Help, profile, exit): just the icon, in a box as tall as the other items to press. */
export const NAVBAR_ICON_BUTTON_CLASS =
  'inline-flex h-8 w-8 min-w-8 shrink-0 items-center justify-center rounded-none border-0 bg-transparent text-surface-light transition-colors hover:text-accent data-[hover=true]:bg-transparent';

/** The event's name beside the clock. The first thing to shorten when the bar fills up, and left out on phones. */
export function NavbarEventName({ name }: { name: string }) {
  if (!name) return null;
  return (
    <span className="hidden min-w-0 truncate text-sm font-semibold text-surface-light sm:block" title={name} data-testid="navbar-event-name">
      {name}
    </span>
  );
}

/**
 * HH:mm:ss wall clock shown next to the logo on dispatch pages. A box as tall as the navbar's buttons
 * (h-8) with its digits centred, so it lines up with them in both looks; the timer font's baseline
 * nudge (meant for timers sitting in a line of label text) is turned off here.
 */
export function LiveClock() {
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span suppressHydrationWarning={true} className="ui-timer !top-0 inline-flex h-8 items-center text-sm font-semibold leading-none text-surface-light" data-testid="navbar-clock">
      {now.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
    </span>
  );
}

/**
 * A plain light/dark switch (the field app's header): saves an explicit light or dark choice (src/lib/theme.ts).
 * Everywhere else the theme is picked in Profile > Preferences or the mobile menu.
 */
export function useThemeToggle() {
  const [isDarkTheme, setIsDarkTheme] = useState(true);
  const [pref, setPref] = useThemePref();
  useEffect(() => {
    setIsDarkTheme(document.documentElement.classList.contains('dark'));
  }, [pref]);
  const toggleTheme = useCallback(() => setPref(isDarkTheme ? 'light' : 'dark'), [isDarkTheme, setPref]);
  return { isDarkTheme, toggleTheme };
}

/** Light / Dark / System in one strip, for the mobile menu. */
function MobileThemeChoice() {
  const [pref, setPref] = useThemePref();
  return (
    <div className="flex items-center justify-between gap-3 px-2 py-2">
      <span className="text-sm font-medium text-surface-light">Theme</span>
      <Segmented label="Theme" value={pref} options={THEME_OPTIONS} onChange={setPref} />
    </div>
  );
}

const menuItemClass = 'block w-full rounded-md px-2 py-2 text-left text-sm font-medium transition';

/** Divider + theme choice + log in/sign up (or profile/logout) at the bottom of the mobile menu. */
export function MobileMenuAccountItems({
  signedIn,
  closeMenu,
  openLogin,
  onLogout,
  showSettings = false,
}: {
  signedIn: boolean;
  closeMenu: () => void;
  openLogin: (mode: LoginMode) => void;
  onLogout: () => void;
  /** Admins: a Settings item under Profile. */
  showSettings?: boolean;
}) {
  const action = (fn: () => void) => () => {
    closeMenu();
    fn();
  };

  return (
    <>
      <div className="my-2 border-t border-surface-liner" />

      <NavbarMenuItem className="mt-1">
        <MobileThemeChoice />
      </NavbarMenuItem>

      {!signedIn ? (
        <>
          <NavbarMenuItem className="mt-1">
            <button className={`${menuItemClass} text-surface-light hover:text-accent`} onClick={action(() => openLogin('login'))}>
              Log in
            </button>
          </NavbarMenuItem>
          <NavbarMenuItem className="mt-1">
            <button className={`${menuItemClass} text-surface-light hover:text-accent`} onClick={action(() => openLogin('signup'))}>
              Sign up
            </button>
          </NavbarMenuItem>
        </>
      ) : (
        <>
          <NavbarMenuItem>
            <Link href="/profile" className={`${menuItemClass} inline-flex items-center gap-2 text-surface-light hover:text-accent`} onClick={closeMenu}>
              <UserRound className="size-4" aria-hidden />
              Profile
            </Link>
          </NavbarMenuItem>
          {showSettings && (
            <NavbarMenuItem>
              <Link href="/settings" className={`${menuItemClass} text-surface-light hover:text-accent`} onClick={closeMenu}>
                Settings
              </Link>
            </NavbarMenuItem>
          )}
          <NavbarMenuItem>
            <button className={`${menuItemClass} text-status-red hover:text-status-red/80`} onClick={action(onLogout)}>
              Logout
            </button>
          </NavbarMenuItem>
        </>
      )}
    </>
  );
}

/**
 * A button home. Off the dispatch screen (`full`) it is the wordmark with its ™, like the website's navbar; on the
 * dispatch screen, where the clock and the event's actions need the room, just the square icon (no ™).
 */
export function BrandLogo({ onClick, full = false }: { onClick: () => void; full?: boolean }) {
  return (
    <button onClick={onClick} className="flex shrink-0 items-center text-surface-light" aria-label="CrowdCAD home">
      {full ? <CrowdcadLockup className="h-7 w-auto" /> : <CrowdcadIcon className="h-6 w-auto" />}
    </button>
  );
}

/**
 * The right end of every navbar: the phone menu toggle, Help (when given), the light/dark switch, and Log In
 * or the profile menu. Shared so the app's navbars look and behave the same.
 */
/** The id of the navbar's slot for a page's own items (NavbarSlot, NavbarSlotPortal). */
export const NAVBAR_SLOT_ID = 'app-navbar-slot';

/** Where a page puts its own navbar items (NavbarSlotPortal). Empty, it takes no space. */
export function NavbarSlot() {
  return <li id={NAVBAR_SLOT_ID} className="flex items-center empty:hidden" />;
}

/** Renders a page's items into the navbar's slot, once the navbar has drawn it; nothing when there is no slot. */
export function NavbarSlotPortal({ children }: { children: React.ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const found = document.getElementById(NAVBAR_SLOT_ID);
    if (found) {
      setSlot(found);
      return;
    }
    // The navbar can draw after the page: watch until the slot appears.
    const observer = new MutationObserver(() => {
      const el = document.getElementById(NAVBAR_SLOT_ID);
      if (el) {
        observer.disconnect();
        setSlot(el);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return slot && slot.isConnected ? createPortal(children, slot) : null;
}

export function NavbarEndActions({
  isMenuOpen,
  slot,
  help,
  ready,
  signedIn,
  onLogin,
  onProfile,
  onSettings,
  onLogout,
  square = false,
}: {
  isMenuOpen: boolean;
  /** Before the other items: a page's own (NavbarSlot). */
  slot?: React.ReactNode;
  help?: React.ReactNode;
  ready: boolean;
  signedIn: boolean;
  onLogin: () => void;
  onProfile: () => void;
  /** Admins: a Settings item under Profile. */
  onSettings?: () => void;
  onLogout: () => void;
  /** Off the dispatch screen, the website's look: a plain Log in. */
  square?: boolean;
}) {
  return (
    <NavbarContent justify="end" className="shrink-0 !grow-0 !basis-auto gap-1 sm:gap-2 md:gap-2">
      {slot && <NavbarItem className="empty:hidden">{slot}</NavbarItem>}
      {help && <NavbarItem>{help}</NavbarItem>}

      {!ready ? (
        <NavbarItem>
          {/* Holds the space while auth loads, so nothing shifts. */}
          <div className="w-10 h-10" />
        </NavbarItem>
      ) : !signedIn ? (
        <>
          <NavbarItem>
            <Button
              variant="bordered"
              aria-label="Log in"
              className={square
                ? 'h-8 min-w-8 !rounded-none border-0 bg-transparent px-3 text-[14.5px] font-semibold uppercase tracking-[0.05em] text-surface-light/75 hover:text-surface-light data-[hover=true]:!bg-transparent'
                : 'h-8 min-w-8 !rounded-full border-surface-liner px-3 text-surface-light hover:bg-surface-deeper'}
              onPress={onLogin}
            >
              {square ? 'Log in' : 'Log In'}
            </Button>
          </NavbarItem>
        </>
      ) : (
        <NavbarItem className="hidden sm:flex">
          <Dropdown placement="bottom-end">
            <DropdownTrigger>
              <button aria-label="Open profile menu" className={NAVBAR_ICON_BUTTON_CLASS}>
                <UserRound className="size-4" />
              </button>
            </DropdownTrigger>
            <DropdownMenu aria-label="Profile menu" className="min-w-40 flex flex-col space-y-1 origin-top-right transform-gpu transition-all duration-150">
              <DropdownItem key="profile" startContent={<UserRound className="size-4" />} className="transition-colors" onPress={onProfile}>
                Profile
              </DropdownItem>
              {onSettings ? (
                <DropdownItem key="settings" startContent={<Settings className="size-4" />} className="transition-colors" onPress={onSettings}>
                  Settings
                </DropdownItem>
              ) : null}
              <DropdownItem key="logout" className="text-status-red" startContent={<LogOut className="size-4" />} onPress={onLogout}>
                Logout
              </DropdownItem>
            </DropdownMenu>
          </Dropdown>
        </NavbarItem>
      )}

      {/* The menu button always sits at the top-right corner, after the theme and account buttons. */}
      <div className="lg:hidden">
        <NavbarMenuToggle
          aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
          className="text-surface-light"
          icon={(open) => <Menu className={`size-6 transition ${open ? 'rotate-90' : ''} text-surface-light`} />}
        />
      </div>
    </NavbarContent>
  );
}
