'use client';

import React from 'react';
import { ICON, LOCKUP_UPRIGHT_TM } from './marks';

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

/** The icon with the upright wordmark and its one ™: the navbar off the dispatch screen, like the website's. */
export function CrowdcadLockup({ className = 'h-7 w-auto' }: { className?: string }) {
  return <Svg mark={LOCKUP_UPRIGHT_TM} className={className} />;
}
