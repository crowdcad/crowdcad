'use client';

import { useEffect, useState, type ReactNode } from 'react';

export interface PageSectionLink {
  id: string;
  label: string;
}

/**
 * Profile and Settings: the home page's 1600px frame with a slim bar of the page's sections on
 * the left (computers only), each a jump link that lights up while its section is on screen. On
 * a phone the bar is gone and the sections simply follow one another.
 */
export default function SectionedPage({
  title,
  sections,
  children,
  testId,
}: {
  title: string;
  sections: PageSectionLink[];
  children: ReactNode;
  testId?: string;
}) {
  const [active, setActive] = useState<string | null>(sections[0]?.id ?? null);
  const ids = sections.map((s) => s.id).join(',');

  useEffect(() => {
    const els = ids
      .split(',')
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    if (els.length === 0 || typeof IntersectionObserver === 'undefined') return;
    // The section whose top is nearest the top of the screen (below the navbar) is the one you're in.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-72px 0px -55% 0px' },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [ids]);

  return (
    <div className="px-4 md:px-8">
      <main
        className="mx-auto grid min-h-[calc(100dvh-3.5rem)] w-full max-w-[1600px] text-surface-light lg:grid-cols-[17rem_minmax(0,1fr)]"
        data-testid={testId}
      >
        <nav aria-label={`${title} sections`} className="hidden lg:block lg:border-r lg:border-surface-liner">
          <div className="sticky top-14 flex flex-col py-8 pr-8">
            {/* the page's heading is the h1 beside this bar */}
            <p className="mb-5 text-3xl font-semibold" aria-hidden>{title}</p>
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                aria-current={active === s.id ? 'location' : undefined}
                className={`border-t border-surface-liner py-3.5 text-lg font-medium last:border-b ${
                  active === s.id ? 'text-accent' : 'text-surface-light hover:text-accent'
                }`}
              >
                {s.label}
              </a>
            ))}
          </div>
        </nav>
        <div className="min-w-0 py-8 lg:pl-10">
          <h1 className="mb-8 text-3xl font-bold lg:sr-only">{title}</h1>
          <div className="space-y-12">{children}</div>
        </div>
      </main>
    </div>
  );
}

/** One section of a SectionedPage: the bar's jump link lands here, clear of the navbar. */
export function PageSection({ id, title, children }: { id: string; title?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={title ? `${id}-title` : undefined} className="scroll-mt-20 space-y-6">
      {title && (
        <h2 id={`${id}-title`} className="text-2xl font-bold">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}
