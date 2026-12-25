/** Saves text as a file. A list of parts is joined, so a very large file never has to be one string. */
export function downloadTextFile(filename: string, content: string | string[], mime: string): void {
  const blob = new Blob(Array.isArray(content) ? content : [content], { type: mime });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.setAttribute('download', filename);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // A large file can still be being saved when click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
