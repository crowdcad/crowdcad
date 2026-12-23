/**
 * CSV output shared by every exporter (event logs, patient records, the audit log).
 * One encoder so they can't drift: each used to carry its own, and only the audit log's
 * guarded against formula injection.
 *
 * Cells that a spreadsheet would run as a formula — those starting with `=`, `+`, `-`, `@`, a tab or a
 * carriage return — get a leading apostrophe, since names, complaints and notes come from users and these
 * files are opened in Excel or Sheets. A cell holding a comma, quote or line break is quoted.
 */

/** One CSV cell, formula-safe and quoted when needed. */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Neutralize formula injection, but never a genuine number: a longitude like -122.48 or a decimal starts
  // with '-' yet is data, not a formula, so only text that isn't a plain number gets the leading apostrophe.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows as CSV. `eol` is the line separator ('\n' by default; some exports want CRLF and a trailing one). */
export function toCsv(rows: (string | number | null | undefined)[][], eol = '\n'): string {
  return rows.map((row) => row.map(csvCell).join(',')).join(eol);
}
