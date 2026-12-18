import pkg from '../../../package.json';

// For container health checks and server consoles: 200 while the app is serving. PocketBase has its own
// (/api/health), so a console checks each part on its own.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { status: 'ok', version: pkg.version },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
