import React, { forwardRef, type ReactNode } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

/** True when the caller labelled the icon (Lucide's own test), so it isn't hidden from screen readers. */
const labelled = (props: object) => Object.keys(props).some((k) => k.startsWith('aria-') || k === 'role' || k === 'title');

/**
 * Lucide's icon with a compact glyph drawn inside the same <svg>. Lucide puts
 * children after its own paths; ui-style.css hides one set or the other. Lucide
 * only adds aria-hidden when there are no children, so it is added here.
 */
export function withCompact(Classic: LucideIcon, compact: ReactNode): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(({ className, ...props }, ref) => (
    <Classic ref={ref} className={className ? `ui-icon ${className}` : 'ui-icon'} {...(labelled(props) ? {} : { 'aria-hidden': true })} {...props}>
      <g className="ui-icon-compact" strokeLinecap="butt" strokeLinejoin="miter" strokeMiterlimit={8}>
        {compact}
      </g>
    </Classic>
  ));
  Icon.displayName = Classic.displayName;
  return Icon as LucideIcon;
}

/**
 * GitHub's mark, from Primer Octicons (mark-github, 24px; MIT, github.com/primer/octicons).
 * A brand mark, so it is the same in both UI styles. Takes Lucide's size,
 * color and className props.
 */
export const Github = forwardRef<SVGSVGElement, LucideProps>(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- taken out so they don't reach the svg
  ({ size = 24, color = 'currentColor', className, strokeWidth: _strokeWidth, absoluteStrokeWidth: _absolute, ...props }, ref) => (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color}
      className={className}
      {...(labelled(props) ? {} : { 'aria-hidden': true })}
      {...props}
    >
      <path d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943" />
    </svg>
  ),
);
Github.displayName = 'Github';

/**
 * One glyph for both UI styles (no Lucide version), drawn like Lucide's icons: 24 grid, stroked in
 * currentColor, same size, color and strokeWidth props. Corners stay sharp (miter joins).
 */
export function sameInBoth(displayName: string, glyph: ReactNode): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(
    ({ size = 24, color = 'currentColor', strokeWidth = 2, absoluteStrokeWidth, className, children, ...props }, ref) => (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth}
        strokeLinecap="butt"
        strokeLinejoin="miter"
        strokeMiterlimit={8}
        className={className}
        {...(labelled(props) ? {} : { 'aria-hidden': true })}
        {...props}
      >
        {glyph}
        {children}
      </svg>
    ),
  );
  Icon.displayName = displayName;
  return Icon as LucideIcon;
}
