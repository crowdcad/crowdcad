import pkg from '../../../package.json';

// The running release, as plain text, for server consoles that show an update badge.
export const dynamic = 'force-static';

export function GET() {
  return new Response(`${pkg.version}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
