/**
 * A non-secret hint ('1' while someone is signed in) that lets the first paint skip a sign-in flash. Never a
 * credential: the real session is the SDK's, and the database rules and server routes decide what it opens.
 */
export function setAuthCookie(signedIn: boolean): void {
  // Browsers drop a Secure cookie set over plain http (a local network address).
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `ccad_auth=${signedIn ? 1 : 0}; Max-Age=${signedIn ? 604800 : 0}; Path=/; SameSite=Lax${secure}`;
}
