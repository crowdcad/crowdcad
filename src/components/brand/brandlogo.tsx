'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ICON, LOCKUP_UPRIGHT_TM, TM } from './marks';

type Mark = { viewBox: string; body: React.ReactNode };

function Svg({ mark, className, style }: { mark: Mark; className?: string; style?: React.CSSProperties }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={mark.viewBox} fill="currentColor" aria-hidden focusable="false" className={className} style={style}>
      {mark.body}
    </svg>
  );
}

/** The square CrowdCAD icon, no ™ (in-app UI). Size it by height (`h-6 w-auto`); it takes the text color. */
export function CrowdcadIcon({ className = 'h-6 w-auto' }: { className?: string }) {
  return <Svg mark={ICON} className={className} />;
}

const ratio = (m: Mark) => {
  const [, , w, h] = m.viewBox.split(' ').map(Number);
  return w / h;
};
const H = 24; // collapsed height (px): the in-app icon size
const REST_SCALE = 1.15; // the full lockup: about 28px tall and 145px wide
const LOCKUP = LOCKUP_UPRIGHT_TM; // the upright wordmark, centred on the icon
const LOCKUP_W = H * ratio(LOCKUP);
const ICON_W = H * ratio(ICON);
const TM_H = H * 0.141;
const TM_LEFT = ICON_W + H * 0.038;
const COLLAPSED_W = TM_LEFT + TM_H * ratio(TM);
const CLIP_RIGHT = `${(1 - ICON_W / LOCKUP_W) * 100}%`;

// Only transform, clip-path and opacity animate. The ™s swap with a delay so exactly one shows at a time.
const CSS = `
.cc-brand-scale{transform:translateY(-50%) scale(${REST_SCALE});transform-origin:left center;transition:transform .45s cubic-bezier(.4,0,.2,1)}
.cc-brand-lockup{clip-path:inset(0 0 0 0);transition:clip-path .45s cubic-bezier(.4,0,.2,1)}
.cc-brand-lockup .tm{transition:opacity .2s .3s}
.cc-brand-tm{opacity:0;transition:opacity .15s}
.cc-brand[data-collapsed='true'] .cc-brand-scale{transform:translateY(-50%) scale(1)}
.cc-brand[data-collapsed='true'] .cc-brand-lockup{clip-path:inset(0 ${CLIP_RIGHT} 0 0)}
.cc-brand[data-collapsed='true'] .cc-brand-lockup .tm{opacity:0;transition-delay:0s}
.cc-brand[data-collapsed='true'] .cc-brand-tm{opacity:1;transition:opacity .25s .3s}
@media (max-width:599px){
.cc-brand{width:${COLLAPSED_W}px!important}
.cc-brand .cc-brand-scale{transform:translateY(-50%) scale(1)}
.cc-brand .cc-brand-lockup{clip-path:inset(0 ${CLIP_RIGHT} 0 0)}
.cc-brand .cc-brand-lockup .tm{opacity:0}
.cc-brand .cc-brand-tm{opacity:1}
}
@media (prefers-reduced-motion:reduce){.cc-brand *{transition:none!important}}
`;

/**
 * The marketing header's logo, a link home. Over the hero it is the full lockup (the upright wordmark centred on
 * the icon, ™ on the wordmark); once the
 * element with id `heroSentinelId` (a marker at the hero's end) scrolls under the header, the wordmark clips away
 * into the icon and the ™ moves to the icon's top right. Without a sentinel it stays the full lockup. Under
 * 600px it is always the icon. Its box keeps the lockup's width, so the links beside it never move.
 */
export function AnimatedBrandLogo({ heroSentinelId, className = 'text-surface-light' }: { heroSentinelId?: string; className?: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const sentinel = heroSentinelId ? document.getElementById(heroSentinelId) : null;
    if (!sentinel) return;
    const headerH = ref.current?.closest('header, nav')?.getBoundingClientRect().height ?? 56;
    const io = new IntersectionObserver(
      ([e]) => setCollapsed(!e.isIntersecting && e.boundingClientRect.top < headerH),
      { rootMargin: `-${Math.round(headerH)}px 0px 0px 0px` },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [heroSentinelId]);

  return (
    <Link
      ref={ref}
      href="/"
      aria-label="CrowdCAD home"
      data-collapsed={collapsed}
      className={`cc-brand relative block shrink-0 ${className}`}
      style={{ width: LOCKUP_W * REST_SCALE, height: H * REST_SCALE }}
    >
      <style>{CSS}</style>
      <span className="cc-brand-scale absolute left-0 top-1/2 block" style={{ width: LOCKUP_W, height: H }}>
        <Svg mark={LOCKUP} className="cc-brand-lockup block h-full w-full" />
        <Svg mark={TM} className="cc-brand-tm absolute top-0 w-auto" style={{ left: TM_LEFT, height: TM_H }} />
      </span>
    </Link>
  );
}
