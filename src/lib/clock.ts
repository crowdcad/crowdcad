/** Clock strings used across the board's logs. */

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "14:05:09" for a timestamp. */
export function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/**
 * The time zone log lines are written in, when not this machine's. A browser writes its own local time; a
 * server (often UTC) can set the zone of the device that sent the change.
 */
let logTimeZone: () => string | undefined = () => undefined;
export function setLogTimeZoneSource(source: () => string | undefined): void {
  logTimeZone = source;
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();
function hhmmIn(date: Date, timeZone: string): string | null {
  try {
    let f = zoneFormats.get(timeZone);
    if (!f) zoneFormats.set(timeZone, (f = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })));
    const parts = f.formatToParts(date);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return part('hour') + part('minute');
  } catch {
    return null;
  }
}

/** True for a time zone name this runtime knows (e.g. "America/Los_Angeles"). */
export function isTimeZone(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && hhmmIn(new Date(0), value) !== null;
}

/** "1405": the time prefix log entries are written with ("1405 - En Route"), for a Date or a timestamp. Always 24-hour. */
export function hhmmOf(at: Date | number = new Date()): string {
  const date = typeof at === 'number' ? new Date(at) : at;
  const zone = logTimeZone();
  return (zone && hhmmIn(date, zone)) || pad2(date.getHours()) + pad2(date.getMinutes());
}
