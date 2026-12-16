'use client';

/** The Tab key's first stop: past the menu, straight to the page. Visible only while it has the focus. */
export function SkipLink() {
  return (
    <a
      href="#content"
      onClick={(e) => {
        const content = document.getElementById('content');
        if (!content) return;
        e.preventDefault(); // the address keeps what the page wrote in it
        content.focus();
      }}
      className="no-print fixed left-4 top-3 z-[70] -translate-y-24 rounded-full bg-brand-950 px-5 py-2.5 text-sm font-semibold text-white shadow-lift focus:translate-y-0 dark:ring-1 dark:ring-white/25"
    >
      Skip to content
    </a>
  );
}
