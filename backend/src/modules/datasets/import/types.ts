import type { BoundaryLevel } from './normalize.js';
import type { FileFormat } from './readers.js';

export type DatasetKind = 'facilities' | 'boundaries' | 'population';

export interface ImportOptions {
  defaultCategory?: string | null;
  duplicateStrategy?: 'skip' | 'insert';
  source?: string | null;
  year?: number | null;
  defaultLevel?: BoundaryLevel | null;
}

/** What a running import is doing, shown to the admin with its progress. */
export type ImportPhase = 'reading' | 'saving' | 'linking' | 'finishing';

export interface ImportProgress {
  phase?: ImportPhase;
  /** Rows read from the file so far. */
  totalRows?: number;
  /** Work done and to do in the current phase (rows saved, facilities linked); total 0 = unknown. */
  done?: number;
  total?: number;
}

export interface ImportContext {
  jobId: string;
  datasetId: string;
  filePath: string;
  format: FileFormat;
  options: ImportOptions;
  defaultSource: string;
  onProgress: (progress: ImportProgress) => Promise<void>;
}

export interface RowIssue {
  row: number;
  message: string;
}

export interface DuplicateIssue {
  row: number;
  name: string | null;
  reason: string;
  matchId?: number | null;
  duplicateOfRow?: number | null;
}

export interface ImportOutcome {
  totalRows: number;
  validRows: number;
  insertedRows: number;
  updatedRows: number;
  duplicateRows: number;
  invalidRows: number;
  fixedRows: number;
  errors: RowIssue[];
  duplicates: DuplicateIssue[];
  warnings: string[];
}
