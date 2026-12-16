/**
 * Minimal RFC 4180 CSV writer. Names come from open data that anyone can edit: a text that a spreadsheet would run as a
 * formula gets an apostrophe in front, which makes it a text again.
 */
export function toCsv(rows: Record<string, unknown>[], columns?: { key: string; label: string }[]): string {
  const cols = columns ?? Object.keys(rows[0] ?? {}).map((key) => ({ key, label: key }));
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    let s = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d.,]+%?$/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map((c) => escape(c.label)).join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => escape(row[c.key])).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
