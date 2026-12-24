import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

// Every built file a board might ask for, for public/sw.js to save. Made once, during `next build`, when the files
// are already there: wherever the app then runs, the list is part of it.
export const dynamic = 'force-static';

const PUBLIC_FILES = ['/alert.mp3', '/icon-512.png', '/crowdcad-loader.svg', '/crowdcad-loader-dark.svg', '/crowdcad_radio_icon.svg'];

export function GET() {
  // Spelled as the browser asks for them: a folder like [eventId] is requested as %5BeventId%5D.
  const root = join(process.cwd(), '.next', 'static');
  const built = existsSync(root)
    ? (readdirSync(root, { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
        .filter((f) => f.isFile() && !f.name.endsWith('.map'))
        .map((f) => `/_next/static/${relative(root, join(f.parentPath, f.name)).split(/[\\/]/).map(encodeURIComponent).join('/')}`)
        .sort()
    : [];
  const files = [...built, ...PUBLIC_FILES];
  const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 16);
  return Response.json({ version, files });
}
