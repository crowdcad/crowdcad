/** The theme's storage key and the pre-paint script (no React here: the server layout imports it). See theme.ts. */
export const THEME_KEY = 'ccad-theme';
export const THEME_QUERY = '(prefers-color-scheme: dark)';

/**
 * Runs before paint, and keeps following the device while the choice is "system" on every page. Keep it in step
 * with theme.ts's applyTheme.
 */
export const THEME_INIT_SCRIPT = `(function(){var q=window.matchMedia('${THEME_QUERY}');function a(){var p='dark';try{p=localStorage.getItem('${THEME_KEY}')||'dark'}catch(e){}var d=p==='system'?q.matches:p!=='light';var r=document.documentElement;r.classList.toggle('dark',d);r.setAttribute('data-theme',d?'dark':'light')}a();try{q.addEventListener('change',a)}catch(e){}})();`;

