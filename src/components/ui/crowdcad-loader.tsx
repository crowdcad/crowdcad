'use client';

import React, { useId } from 'react';

const OUTER_PATH =
  'M1100.09,280.13V800.87A154.0 154.0 0 0 1 946.09,954.87H329.41A154.0 154.0 0 0 1 175.41,800.87V280.13A154.0 154.0 0 0 1 329.41,126.13H946.09A154.0 154.0 0 0 1 1100.09,280.13V800.87A154.0 154.0 0 0 1 946.09,954.87H329.41A154.0 154.0 0 0 1 175.41,800.87V280.13A154.0 154.0 0 0 1 329.41,126.13H946.09A154.0 154.0 0 0 1 1100.09,280.13';
const INNER_PATH =
  'M363.51,426.19V655.01A154.0 154.0 0 0 0 517.51,809.01H760.01A154.0 154.0 0 0 0 914.01,655.01V426.19A154.0 154.0 0 0 0 760.01,272.19H517.51A154.0 154.0 0 0 0 363.51,426.19V655.01A154.0 154.0 0 0 0 517.51,809.01H760.01A154.0 154.0 0 0 0 914.01,655.01V426.19A154.0 154.0 0 0 0 760.01,272.19H517.51A154.0 154.0 0 0 0 363.51,426.19';

const KEYFRAMES = `
@keyframes cc-o{0%{stroke-dashoffset:-132.56;animation-timing-function:cubic-bezier(.55,0,.3,1)}60%{stroke-dashoffset:-3433.36;animation-timing-function:cubic-bezier(.45,0,.55,1)}71%{stroke-dashoffset:-3358.78;animation-timing-function:cubic-bezier(.45,0,.55,1)}79%,100%{stroke-dashoffset:-3375.00}}
@keyframes cc-i{0%{stroke-dashoffset:-38.95;animation-timing-function:cubic-bezier(.55,0,.3,1)}60%{stroke-dashoffset:-1983.61;animation-timing-function:cubic-bezier(.45,0,.55,1)}71%{stroke-dashoffset:-1939.67;animation-timing-function:cubic-bezier(.45,0,.55,1)}79%,100%{stroke-dashoffset:-1949.23}}
@keyframes cc-pulse{50%{opacity:.55}}
.cc-o{animation:cc-o 1.6s infinite}.cc-i{animation:cc-i 1.6s infinite}
@media (prefers-reduced-motion: reduce){.cc-o,.cc-i{animation:none}.cc-mark{animation:cc-pulse 1.6s ease-in-out infinite}}
`;

/**
 * The CrowdCAD loading mark (public/crowdcad-loader.svg), drawn inline so it takes the text color:
 * set it with a text class (`text-accent`, `text-surface-faint`, `text-white` on an accent fill).
 */
export default function CrowdcadLoader({ className = 'h-10 w-10', label = 'Loading' }: { className?: string; label?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const mo = `cc-mo-${id}`;
  const mi = `cc-mi-${id}`;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" role="img" aria-label={label} className={className} data-testid="crowdcad-loader">
      <style>{KEYFRAMES}</style>
      <g className="cc-mark" fill="currentColor" transform="matrix(1 0 -0.17992 1 0 0)">
        <defs>
          <mask id={mo} maskUnits="userSpaceOnUse" x="-200" y="-200" width="1600" height="1500">
            <rect x="-200" y="-200" width="1600" height="1500" fill="#fff" />
            <path className="cc-o" d={OUTER_PATH} fill="none" stroke="#000" strokeWidth="292" strokeDasharray="255.60 2986.83" strokeDashoffset="-132.56" />
          </mask>
          <mask id={mi} maskUnits="userSpaceOnUse" x="-200" y="-200" width="1600" height="1500">
            <rect x="-200" y="-200" width="1600" height="1500" fill="#fff" />
            <path className="cc-i" d={INNER_PATH} fill="none" stroke="#000" strokeWidth="292" strokeDasharray="150.93 1759.34" strokeDashoffset="-38.95" />
          </mask>
        </defs>
        <path mask={`url(#${mo})`} fillRule="evenodd" d="M173.7,145.25H1101.8V935.75H173.7ZM317.12,247.02V833.98H958.38V247.02Z" />
        <path mask={`url(#${mi})`} fillRule="evenodd" d="M361.8,291.3H915.72V789.9H361.8ZM505.22,393.07V688.13H772.3V393.07Z" />
      </g>
    </svg>
  );
}
