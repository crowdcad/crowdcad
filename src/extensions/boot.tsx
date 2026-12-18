'use client';
/**
 * Installs the build's extension packs in the browser (and for server
 * rendering of client components). In the root layout, so it loads before any
 * page renders.
 */
import './installed';
import { withMember } from './index';

export default function ExtensionsBoot() {
  return (
    <>
      {withMember('Global').map(({ id, Global }) => (
        <Global key={id} />
      ))}
    </>
  );
}
