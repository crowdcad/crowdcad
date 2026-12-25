/**
 * Firebase and PocketBase keep the same fields, the documentation lists them, and the tests cover both backends.
 * Firestore stores whatever it's given; PocketBase needs every field declared (scripts/pocketbase-schema.js).
 * tests/rules/shared does the same for who may read and write.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from './backendParity.samples';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { COLLECTIONS, USER_FIELDS } = require('../../scripts/pocketbase-schema.js') as { COLLECTIONS: Record<string, { name: string }[]>; USER_FIELDS: { name: string }[] };

const names = (fields: { name: string }[]) => fields.map((f) => f.name).sort();
const read = (path: string) => readFileSync(path, 'utf8');

/** In the schema and in no type: PocketBase's own bookkeeping. */
const POCKETBASE_ONLY: Record<string, string[]> = { events: ['savedAt'] };

describe('PocketBase declares every field the app keeps', () => {
  it.each(Object.entries(SAMPLES))('%s (scripts/pocketbase-schema.js)', (collection, sample) => {
    const typed = Object.keys(sample).filter((f) => f !== 'id');
    expect(names(COLLECTIONS[collection])).toEqual([...typed, ...(POCKETBASE_ONLY[collection] ?? [])].sort());
  });
});

describe('docs/ICD.md lists every field', () => {
  // Rows of the table under "### 3.x `collection`", and rows elsewhere written `collection.field`.
  const documented: Record<string, Set<string>> = {};
  let section = '';
  for (const line of read('docs/ICD.md').split(/\r?\n/)) {
    if (line.startsWith('#')) section = line.match(/^###+ [\d.]+ `(\w+)`/)?.[1] ?? '';
    // The first cell: one field, or several (`scheduleStart`, `scheduleEnd`).
    const cell = line.match(/^\| (`[\w.]+`(?:, `[\w.]+`)*) \|/)?.[1] ?? '';
    for (const [, name] of cell.matchAll(/`([\w.]+)`/g)) {
      const [collection, field] = name.includes('.') ? name.split('.') : [section, name];
      if (collection) (documented[collection] ??= new Set()).add(field);
    }
  }

  it.each(Object.keys(COLLECTIONS))('%s', (collection) => {
    expect([...(documented[collection] ?? [])].filter((f) => f !== 'id').sort()).toEqual(names(COLLECTIONS[collection]));
  });

  it('users (the fields CrowdCAD adds)', () => {
    expect([...(documented.users ?? [])]).toEqual(expect.arrayContaining(names(USER_FIELDS)));
  });
});

describe('browser tests run on both backends', () => {
  it('says why where a feature or scenario runs on only one', () => {
    const unexplained: string[] = [];
    for (const file of readdirSync('tests/e2e/features', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.feature'))) {
      const lines = read(`tests/e2e/features/${file}`).split(/\r?\n/);
      lines.forEach((line, i) => {
        if (/@(firebase|pocketbase)-only/.test(line) && !lines[i - 1]?.trim().startsWith('#')) unexplained.push(`${file}:${i + 1}`);
      });
    }
    expect(unexplained, 'Put a "# why" line above the tag').toEqual([]);
  });
});

describe('one PocketBase version', () => {
  it('is the same in the container, CI and the docs', () => {
    const version = read('Dockerfile.pocketbase').match(/PB_VERSION=([\d.]+)/)?.[1];
    expect(version).toBeTruthy();
    expect(read('.github/workflows/ci.yml')).toContain(`POCKETBASE_VERSION: '${version}'`);
    expect(read('docs/ICD.md')).toContain(`PocketBase v${version}`);
    expect(read('docs/SETUP_POCKETBASE.md')).toContain(`(currently ${version})`);
  });
});
