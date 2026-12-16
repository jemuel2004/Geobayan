import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/utils/csv.js';

const cells = (csv: string) => csv.split('\r\n')[1];

describe('toCsv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv([{ a: 'Cebu, City', b: 'The "Plaza"', c: 'two\nlines' }])).toBe('a,b,c\r\n"Cebu, City","The ""Plaza""","two\nlines"\r\n');
  });

  it('leaves empty values empty', () => {
    expect(cells(toCsv([{ a: null, b: undefined, c: 0, d: false }]))).toBe(',,0,false');
  });

  it('never lets a name run as a formula', () => {
    expect(cells(toCsv([{ a: '=HYPERLINK("https://example.com")', b: '@SUM(A1)', c: '+63 912 000 0000', d: '-cmd' }]))).toBe(
      `"'=HYPERLINK(""https://example.com"")",'@SUM(A1),'+63 912 000 0000,'-cmd`,
    );
  });

  it('keeps numbers as they are', () => {
    expect(cells(toCsv([{ a: -3.5, b: '-3.5', c: '+12%', d: 'Barangay 1-A' }]))).toBe('-3.5,-3.5,+12%,Barangay 1-A');
  });
});
