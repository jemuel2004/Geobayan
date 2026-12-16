/** Where this browser remembers a chosen theme; nothing is stored while it follows the device. */
export const THEME_KEY = 'gb.theme';

/** Color of the browser's own bar around the page. */
export const THEME_COLOR = { light: '#f6f4ee', dark: '#061f24' } as const;

/**
 * Runs in the page's head, before anything is drawn, so that a dark page never flashes white while it loads (see the
 * Next.js guide "Preventing flash before hydration"). lib/theme.tsx takes over once the page is running.
 */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem('${THEME_KEY}')}catch(e){}if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t})()`;
