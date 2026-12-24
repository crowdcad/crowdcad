"use client";
import { useSignOutCheck } from '@/hooks/useSignOutCheck';
import { ExitDoor } from '@/components/ui/icons';
import { answerWait } from '@/lib/offline/connection';
import { loadSavedEvent } from '@/lib/offline/savedEvents';

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { authService, dbService } from "@/lib/services";
import { useAuth } from "@/hooks/useauth";
import { useAdmin } from "@/hooks/useAdmin";
import { useDispatchVocabulary } from "@/hooks/useDispatchVocabulary";
import { isEventEnded } from "@/lib/eventStatus";
import { hasPostingSchedule } from "@/lib/postingTimes";
import type { Event } from "@/app/types";

import {
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenu,
  NavbarMenuItem,
} from "@heroui/react";

import HelpButton from '@/components/training/HelpButton';
import { BrandLogo, navLinkClass, NavbarEndActions, NavbarSlot, LiveClock, NavbarEventName, NAVBAR_ICON_BUTTON_CLASS, LoginModalLazy, MobileMenuAccountItems } from '@/components/layout/navbarshared';

export default function AppNavbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, ready } = useAuth();
  const { isAdmin } = useAdmin();
  const { activePreset: dispatchVocabularyPreset } = useDispatchVocabulary();
  const t = useCallback(
    (key: string) => dispatchVocabularyPreset.terms[key] ?? key,
    [dispatchVocabularyPreset]
  );

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<"login" | "signup">("login");

  const isDispatch = !!(pathname && /^\/events\/[^/]+\/dispatch(?:$|\/|\?)/.test(pathname));
  const dispatchEventId = pathname?.match(/^\/events\/([^/?#]+)\/dispatch(?:$|[/?#])/)?.[1] ?? null;

  const navItems = [
    { label: "Home", href: "/" },
    { label: "Venues", href: "/venues/selection" },
    // Always listed, so they never pop in: everyone sees the calendar and their own roster entry (admins see and
    // edit all of both, src/lib/roster.ts, src/lib/calendar.ts). Not on the dispatch page's own menu.
    { label: "Roster", href: "/roster" },
    { label: "Calendar", href: "/calendar" },
  ];

  // Whether the current dispatch event actually has something for these
  // buttons to open — an event with no posting schedule configured gets no
  // button rather than one that opens an empty modal. Defaults to shown
  // (true) until the event doc loads, to avoid the button popping in after
  // a flash of nothing.
  const [postingScheduleEnabled, setPostingScheduleEnabled] = useState(true);
  const [eventEnded, setEventEnded] = useState(false);
  const [eventName, setEventName] = useState('');
  const [eventOwnerId, setEventOwnerId] = useState<string | null>(null);

  const uid = user?.uid;
  useEffect(() => {
    let cancelled = false;
    let answered = false;
    const show = (data: Event | null) => {
      setPostingScheduleEnabled(hasPostingSchedule(data));
      setEventEnded(data ? isEventEnded(data) : false);
      setEventOwnerId(data?.userId ?? null);
      setEventName(data?.name ?? '');
    };
    // With no connection: the copy the board opens from.
    const showSaved = async () => {
      if (!isDispatch || !dispatchEventId || !uid) return;
      const copy = await loadSavedEvent(decodeURIComponent(dispatchEventId), uid).catch(() => null);
      if (copy && !cancelled && !answered) show(copy.event);
    };
    const waiting = setTimeout(() => void showSaved(), answerWait());

    const loadDispatchNavState = async () => {
      if (!isDispatch || !dispatchEventId) {
        setPostingScheduleEnabled(true);
        setEventEnded(false);
        setEventOwnerId(null);
        setEventName('');
        return;
      }

      try {
        const docSnap = await dbService.getDocument<Event>('events', decodeURIComponent(dispatchEventId));
        if (cancelled) return;
        answered = true;
        show(docSnap.exists ? docSnap.data : null);
      } catch {
        if (cancelled) return;
        setPostingScheduleEnabled(true);
        void showSaved();
      }
    };

    void loadDispatchNavState();

    return () => {
      cancelled = true;
      clearTimeout(waiting);
    };
  }, [isDispatch, dispatchEventId, uid]);

  // Only the event's creator or a site admin can end it.
  const canEndEvent = isAdmin || (!!user && !!eventOwnerId && user.uid === eventOwnerId);

  // Flip instantly on the dispatch page's own "End Event" action, instead of
  // waiting on the one-time fetch above to notice.
  useEffect(() => {
    const onEnded = () => setEventEnded(true);
    window.addEventListener('dispatch-event-ended', onEnded);
    return () => window.removeEventListener('dispatch-event-ended', onEnded);
  }, []);

  const dispatchItems = [
    ...(postingScheduleEnabled
      ? [{
          label: "Posting Schedule",
          onClick: () => window.dispatchEvent(new CustomEvent('open-posting-schedule')),
        }]
      : []),
    {
      label: "Event Summary",
      onClick: () => window.dispatchEvent(new CustomEvent('open-event-summary'))
    },
    ...(canEndEvent
      ? [{
          label: eventEnded ? "Event Ended" : "End Event",
          onClick: () => window.dispatchEvent(new CustomEvent('open-end-event')),
        }]
      : []),
  ];
  const leaveBoard = () => router.push('/venues/selection');

  const isActive = (href: string) => pathname === href;
  // 56px in all, counting the 1px bottom border off the dispatch screen, so a page sized to 100dvh - 3.5rem
  // fits without scrolling.
  const wrapperHeightClass = isDispatch ? 'h-14' : 'h-[calc(3.5rem-1px)]';
  // Off the dispatch screen the bar's content lines up with the pages' 1600px frame: the same side padding as
  // the pages (16px, 32px from md), which only pushes the content in once the screen is narrower than the frame.
  // (The padding is on the bar's wrapper below, as the pages put theirs outside their 1600px frame.)
  const containerWidthClass = isDispatch ? 'max-w-none' : 'max-w-[1600px]';
  const desktopNavGapClass = 'gap-1 pl-2';

  // Optional: You can add logic here to check if the user is actually an admin
  // const isAdmin = user?.email === "admin@yourdomain.com"; 

  const { askToSignOut, dialog: signOutDialog } = useSignOutCheck();
  const onLogout = async () => {
    await authService.signOut();
    document.cookie = "ccad_auth=0; Max-Age=0; Path=/; SameSite=Lax";
    router.refresh();
    router.push("/");
  };

  return (
    <>
      <Navbar
        isBlurred={false}
        position="sticky"
        maxWidth="full"
        isMenuOpen={isMenuOpen}
        onMenuOpenChange={setIsMenuOpen}
        classNames={{
          base:
            `app-navbar sticky top-0 z-[300] ${isDispatch ? 'bg-surface-deep' : 'bg-surface-deepest border-b border-surface-liner'}`,
          wrapper:
            `${wrapperHeightClass} ${isDispatch ? 'px-4 sm:px-6 md:px-6 lg:px-6 xl:px-6 2xl:px-6' : 'px-4 sm:px-4 md:px-8 lg:px-8 xl:px-8 2xl:px-8'} flex items-center`,
          item: "text-[16px] leading-6",
          content: "items-center",
          toggle: "lg:hidden",
          menu:
            `fixed inset-x-0 top-14 h-[calc(100dvh-3.5rem)] z-[350] bg-surface-deep/95 backdrop-blur supports-[backdrop-filter]:bg-opacity-90 ` +
            'overflow-y-auto pt-2 pb-6 border-t border-base-200',
          menuItem: "justify-center text-surface-light",
        }}
      >
        <div className={`flex w-full items-center justify-between ${containerWidthClass} mx-auto`}>
          <div className="relative z-[30] min-w-0 flex flex-1 items-center gap-2 sm:gap-4 md:gap-6">
            <NavbarBrand className="shrink-0 !grow-0 !basis-auto">
              <BrandLogo full={!isDispatch} onClick={() => router.push("/")} />
              {/* LiveClock next to logo when on dispatch page */}
              {isDispatch && (
                <div className="ml-3 flex items-center sm:ml-4 md:ml-6">
                  <LiveClock />
                </div>
              )}
            </NavbarBrand>
            {isDispatch && <NavbarEventName name={eventName} />}
            {/* Organization selector removed — use Profile > Affiliations instead */}

            {/* Desktop nav links */}
          <NavbarContent 
            className={`hidden lg:flex flex-none ${desktopNavGapClass}`}
            justify="start"
          >
            {isDispatch ? (
              // Dispatch page navigation
              <>{dispatchItems.map(({ label, onClick }) => (
                <NavbarItem key={label}>
                  <button
                    onClick={onClick}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium transition text-surface-light hover:text-accent"
                  >
                    {t(label)}
                  </button>
                </NavbarItem>
              ))}
                <NavbarItem>
                  <button type="button" onClick={leaveBoard} aria-label="Exit to venues" title="Exit to venues" className={NAVBAR_ICON_BUTTON_CLASS} data-testid="leave-board">
                    <ExitDoor className="size-4" />
                  </button>
                </NavbarItem>
              </>
            ) : (
              navItems.map(({ label, href }) => (
                <NavbarItem key={href} isActive={isActive(href)}>
                  <Link href={href} className={navLinkClass(isActive(href))}>
                    {label}
                  </Link>
                </NavbarItem>
              ))
            )}
          </NavbarContent>
          </div>

          <NavbarEndActions
              isMenuOpen={isMenuOpen}
              slot={isDispatch ? <NavbarSlot /> : null}
              help={isDispatch ? <HelpButton /> : null}
              ready={ready}
              signedIn={!!user}
              onLogin={() => {
                setIsMenuOpen(false);
                setLoginMode("login");
                setLoginOpen(true);
              }}
              onProfile={() => router.push("/profile")}
              onSettings={isAdmin ? () => router.push("/settings") : undefined}
              onLogout={() => askToSignOut(onLogout)}
              square={!isDispatch}
            />
        </div>

        {/* MOBILE MENU */}
        <NavbarMenu className="bg-surface-deep border-t border-surface-liner pt-6">
          {isDispatch ? (
            [...dispatchItems, { label: 'Exit to venues', onClick: leaveBoard }].map(({ label, onClick}) => (
              <NavbarMenuItem key={label}>
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onClick();
                  }}
                  className="block w-full text-left text-[18px] px-2 py-2 hover:opacity-80"
                >
                  {t(label)}
                </button>
              </NavbarMenuItem>
            ))
          ) : (
            navItems.map(({ label, href }) => (
              <NavbarMenuItem key={href}>
                <Link
                  href={href}
                  onClick={() => setIsMenuOpen(false)}
                  className={`block w-full rounded-md px-2 py-2 text-left text-sm font-medium transition ${
                    isActive(href) ? "text-surface-light" : "text-surface-faint hover:text-accent"
                  }`}
                >
                  {label}
                </Link>
              </NavbarMenuItem>
            ))
          )}

          <MobileMenuAccountItems
            signedIn={!!user}
            closeMenu={() => setIsMenuOpen(false)}
            openLogin={(mode) => {
              setLoginMode(mode);
              setLoginOpen(true);
            }}
            onLogout={() => askToSignOut(onLogout)}
            showSettings={isAdmin}
          />
        </NavbarMenu>
      </Navbar>

      {signOutDialog}
      {loginOpen && (
        <LoginModalLazy
          open={loginOpen}
          mode={loginMode}
          onClose={() => setLoginOpen(false)}
          setMode={setLoginMode}
        />
      )}
    </>
  );
}