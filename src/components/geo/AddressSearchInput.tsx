'use client';

import { useCallback, useRef, useState } from 'react';
import { Input } from '@heroui/react';
import { MapPin } from '@/components/ui/icons';
import { searchPlaces, type PlaceResult } from '@/lib/geo/geocode';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';
import SearchDropdown from './SearchDropdown';
import { INPUT_LOADER } from './inputLoader';

/**
 * An address field that looks the address up on Enter (the same place search as the maps, which asks for
 * light use, so never per keystroke). One match fills in its full address straight away; several are listed
 * to pick from. The pick is reported so venue setup's map can open there. Typed text is always kept as the
 * address, whether or not it was looked up.
 */
export default function AddressSearchInput({
  value,
  onChange,
  onPlace,
  label = 'Address',
  placeholder = 'Street, city, then Enter to find it',
  classNames,
}: {
  value: string;
  onChange: (address: string) => void;
  /** The place picked; null once the text is edited away from it. */
  onPlace: (place: PlaceResult | null) => void;
  label?: string;
  placeholder?: string;
  classNames?: { label?: string; inputWrapper?: string; input?: string };
}) {
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [found, setFound] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    setResults(null);
    setNote(null);
  }, []);

  const pick = (r: PlaceResult) => {
    setResults(null);
    setNote(null);
    setFound(true);
    onChange(r.label.slice(0, 200));
    onPlace(r);
  };

  const run = async () => {
    if (!value.trim()) return;
    setNote(null);
    setSearching(true);
    try {
      const list = await searchPlaces(value);
      if (list.length === 1) pick(list[0]!);
      else if (list.length) setResults(list);
      else setNote('Not found on the map. The address is kept as typed.');
    } catch {
      setNote("Couldn't look it up. The address is kept as typed.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <Input
        label={label}
        placeholder={placeholder}
        labelPlacement="outside"
        variant="flat"
        maxLength={200}
        value={value}
        onValueChange={(text) => {
          setFound(false);
          setNote(null);
          onPlace(null);
          onChange(text);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          void run();
        }}
        // A pin once it's found on the map (the Map step opens there); nothing under the box moves.
        endContent={
          searching ? (
            <CrowdcadLoader className={INPUT_LOADER} label="Searching" />
          ) : found ? (
            <span title="Found on the map: the Map step opens here" className="shrink-0 text-accent">
              <MapPin className="h-4 w-4" aria-label="Found on the map" />
            </span>
          ) : null
        }
        classNames={classNames}
        data-testid="venue-address"
      />
      {/* Results and messages drop down over what's below, rather than pushing it down. */}
      <SearchDropdown results={results} message={note} onPick={pick} onClose={close} rootRef={rootRef} testId="venue-address-results" />
    </div>
  );
}
