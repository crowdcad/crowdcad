'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { pageTitle } from '@/lib/pageTitle';

/**
 * Sets the browser tab's title from the page's address (src/lib/pageTitle.ts). Next writes the root layout's
 * title again once its metadata has streamed in, so this one is put back whenever the head's title changes.
 */
export default function PageTitle() {
  const pathname = usePathname();
  useEffect(() => {
    const title = pathname ? pageTitle(pathname) : null;
    if (!title) return;
    const before = document.title;
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (document.title === title) document.title = before;
    };
  }, [pathname]);
  return null;
}
