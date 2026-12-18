'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Input } from '@heroui/react';
import { searchPlaces, type PlaceResult } from '@/lib/geo/geocode';
import type { LatLon } from '@/lib/geo/types';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';
import SearchDropdown from './SearchDropdown';
import { INPUT_LOADER_SM } from './inputLoader';

/**
 * Place search for the live map (D55): a place name, address or typed
 * coordinates, searched on Enter. One result moves the map straight there;
 * several are listed to pick from.
 */
export default function PlaceSearch({
  near,
  onPick,
  className,
  initialQuery,
  autoGo = false,
}: {
  /** Results near this position rank first (usually the map's center). */
  near?: () => LatLon | undefined;
  onPick: (result: PlaceResult) => void;
  className?: string;
  /** Text already in the box when it opens (the venue's address), still editable. */
  initialQuery?: string;
  /** Search `initialQuery` once on open and go to its best match, without listing the others. */
  autoGo?: boolean;
}) {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    setResults(null);
    setError(null);
  }, []);

  const pick = (r: PlaceResult) => {
    setResults(null);
    setError(null);
    onPick(r);
  };

  // Opening at the venue's address: go to its best match once.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!autoGo || autoRan.current || !initialQuery?.trim()) return;
    autoRan.current = true;
    searchPlaces(initialQuery, near?.())
      .then((found) => found[0] && onPick(found[0]))
      .catch(() => {});
    // Runs once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async () => {
    setError(null);
    setSearching(true);
    try {
      const found = await searchPlaces(query, near?.());
      if (found.length === 1) pick(found[0]!);
      else setResults(found);
      if (found.length === 0) setError('No places found. Try a different name or an address.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Place search failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative min-w-[240px] ${className ?? ''}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <Input
          size="sm"
          aria-label="Find a place or coordinates (press Enter)"
          placeholder="Find a place, address, or coordinates (37.7694, -122.4862)"
          value={query}
          onValueChange={(v) => {
            setQuery(v);
            setError(null);
          }}
          classNames={{
            input: 'outline-none focus:outline-none data-[focus=true]:outline-none focus:ring-0 focus-visible:ring-0',
            inputWrapper: 'group-data-[focus-visible=true]:ring-0 group-data-[focus-visible=true]:ring-offset-0',
          }}
          endContent={searching ? <CrowdcadLoader className={INPUT_LOADER_SM} label="Searching" /> : undefined}
        />
      </form>
      {/* Results and messages drop down over what's below, rather than pushing it down. */}
      <SearchDropdown results={results && results.length > 1 ? results : null} message={error} onPick={pick} onClose={close} rootRef={rootRef} />
    </div>
  );
}
