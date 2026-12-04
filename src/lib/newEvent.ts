// A new event is built at /events/new/create?venueId=… and only written to the
// database when the builder's "Create Event" is pressed, so backing out of
// setup never leaves an empty event behind.
export const NEW_EVENT_ID = 'new';

/**
 * The builder for a new event at a venue. `schedule` sets it up ahead of time: its last step schedules it on the
 * calendar (status 'scheduled') instead of launching it, and `date` ("YYYY-MM-DD") starts it on that day.
 */
export const newEventCreatePath = (venueId: string, opts?: { schedule?: boolean; date?: string }) =>
  `/events/${NEW_EVENT_ID}/create?venueId=${encodeURIComponent(venueId)}` +
  (opts?.schedule ? '&schedule=1' : '') +
  (opts?.date ? `&date=${encodeURIComponent(opts.date)}` : '');

/** The builder for a scheduled event, to change its setup before it is launched. */
export const scheduledEventEditPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}/create?schedule=1`;
