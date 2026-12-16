import { saveFile, toCsv, type CsvColumn } from '@/lib/csv';
import { placeName } from '@/lib/format';
import type { AreaStatRow, Category } from '@/lib/types';

/** Saves areas with their figures and the number of facilities of every type, as a table for a spreadsheet. */
export function saveAreas(name: string, rows: AreaStatRow[], categories: Category[], provinces?: Map<string, string>): void {
  const columns: CsvColumn<AreaStatRow>[] = [
    { header: 'PSGC code', value: (r) => r.psgcCode },
    { header: 'Name', value: (r) => r.name },
    { header: 'Kind', value: (r) => placeName(r.name, r.level).kind },
    ...(provinces ? [{ header: 'Province', value: (r: AreaStatRow) => provinces.get(r.psgcCode.slice(0, 5)) }] : []),
    { header: 'Population', value: (r) => r.population },
    { header: 'Census year', value: (r) => r.censusYear },
    { header: 'Land area (km2)', value: (r) => r.areaKm2 },
    { header: 'Facilities in service', value: (r) => r.facilities },
    { header: 'Facilities per 10,000 people', value: (r) => r.facilitiesPer10k },
    { header: 'People per km2', value: (r) => r.density },
    ...categories.map((c) => ({ header: c.name, value: (r: AreaStatRow) => r.byCategory[c.code] ?? 0 })),
  ];
  const file = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  saveFile(`geobayan-${file}.csv`, new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' }));
}
