'use client';
import { useEffect, useState } from 'react';

/**
 * The single-use token of an emailed link: `undefined` until the page has looked, `null` without one. Ours come after
 * the `#`, which browsers keep to themselves, so the token never reaches a server's log. Links in the query are
 * Firebase's (`oobCode`) and those sent before that.
 */
export function useLinkToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const { hash, search } = window.location;
    const query = new URLSearchParams(search);
    setToken(new URLSearchParams(hash.slice(1)).get('token') || query.get('oobCode') || query.get('token') || null);
  }, []);
  return token;
}
