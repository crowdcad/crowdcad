/// <reference path="../pb_data/types.d.ts" />

/**
 * Every save of an event, or of a document under one, gets a later `savedAt` than the save before it. `savedAt` is
 * the record's version (src/lib/services/pocketbase/docPaths.ts, versionOf), and PocketBase alone stamps two saves in
 * the same tick of the clock with the same time: the second of two dispatchers would overwrite the first, unseen.
 */
onRecordUpdate((e) => {
  const before = Date.parse(e.record.original().getString('savedAt').replace(' ', 'T'));
  if (before) {
    const at = new Date(Math.max(Date.now(), before + 1));
    // set() is ignored for a date PocketBase stamps itself.
    e.record.setRaw('savedAt', new DateTime(at.toISOString().replace('T', ' ')));
  }
  e.next();
}, 'events', 'event_docs');
