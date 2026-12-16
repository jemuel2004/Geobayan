'use client';

import clsx from 'clsx';
import {
  Ban,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Download,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  LoaderCircle,
  Minus,
  Upload,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { CategorySelect } from '@/components/category-select';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClass } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/field';
import { IconTile } from '@/components/ui/icon-tile';
import { Segmented } from '@/components/ui/segmented';
import { api, errorMessage, uploadForm, useApi } from '@/lib/api';
import { formatBytes, formatNumber } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { Category, Dataset, DatasetKind, Group, ImportJob, ImportJobSummary } from '@/lib/types';
import {
  ACCEPT,
  ALL_EXTENSIONS,
  downloadSample,
  hasSample,
  inspectFile,
  LEVEL_LABEL,
  LEVEL_ORDER,
  normalizeKey,
  nameFromFile,
  type BoundaryLevel,
  type FieldResult,
  type FileCheck,
} from './file-check';
import { describeImport, importShare } from './import-progress';
import { KIND_INFO, KIND_ORDER } from './kinds';

/** Official PSA/NAMRIA boundaries (see docs/DATA_SOURCES.md). */
const HDX_BOUNDARIES = 'https://data.humdata.org/dataset/cod-ab-phl';
const MAX_FILES = 200;

const FORMAT_HELP: Record<DatasetKind, { rows: [string, string][]; note: string }> = {
  boundaries: {
    rows: [
      ['psgc_code', 'PSA area code. HDX files: ADM4_PCODE.'],
      ['name', 'Area name. HDX files: ADM4_EN.'],
      ['level', 'barangay, municipality, province or region (read from HDX columns).'],
      ['parent_psgc', 'Optional: code of the area it belongs to.'],
    ],
    note: 'Polygons in WGS 84 (EPSG:4326). Export shapefiles as GeoJSON in QGIS first; for the whole country, use the gis-processing tool.',
  },
  population: {
    rows: [
      ['psgc_code', 'PSA area code of each barangay, in the same format as your boundaries.'],
      ['population', 'Total population, e.g. 4512 or 4,512.'],
      ['year', 'Optional: census year.'],
      ['households', 'Optional.'],
    ],
    note: 'From a PSA census table: keep the code and population columns, then save as CSV.',
  },
  facilities: {
    rows: [
      ['latitude, longitude', 'Decimal degrees, e.g. 10.7202 and 122.5621 (not needed in GeoJSON).'],
      ['category', 'A code, name or local term: health_center, school, BHS, RHU, palengke…'],
      ['name', 'Recommended.'],
      ['status, address, capacity', 'Optional. Other columns are kept as extra details.'],
    ],
    note: 'From Excel: File > Save As > "CSV (Comma delimited)".',
  },
};

const KIND_NOUN: Record<DatasetKind, [string, string]> = {
  boundaries: ['boundary file', 'boundary files'],
  population: ['population file', 'population files'],
  facilities: ['facility file', 'facility files'],
};
const plural = (n: number, [one, many]: [string, string]) => `${formatNumber(n)} ${n === 1 ? one : many}`;

type ItemStatus = 'checking' | 'ready' | 'skipped' | 'waiting' | 'uploading' | 'uploaded' | 'failed' | 'not-uploaded';

interface Item {
  key: string;
  file: File;
  /** Path inside a chosen or dropped folder, else the file name. */
  path: string;
  check: FileCheck | null;
  kind: DatasetKind | null;
  /** Options for files that lack a column. */
  category: string;
  year: string;
  level: string;
  status: ItemStatus;
  progress: number | null;
  jobId: string | null;
  error: string | null;
}

interface GroupState {
  target: 'new' | 'existing';
  /** null: use the suggested name. */
  name: string | null;
  source: string;
  existingId: string;
}

export interface ImportDialogProps {
  open: boolean;
  onClose: () => void;
  /** Import into this dataset (its kind is fixed). */
  dataset?: Dataset | null;
  /** Kind to assume for files whose content does not tell. */
  kind?: DatasetKind | null;
  /** Called when the imports have finished. */
  onDone?: () => void;
}

/**
 * Batch import: drop one file, many files or whole folders. Each file is checked in the browser,
 * its kind (and boundary level) recognised, and everything is imported in the right order
 * (regions → provinces → cities/municipalities → barangays → population → facilities), one dataset
 * per kind. Files are uploaded first; the server then imports them one by one in the background.
 */
export function ImportDialog(props: ImportDialogProps) {
  // Mounted on open, so every import starts from a clean form.
  return props.open ? <ImportFlow {...props} /> : null;
}

/** Category whose code appears in the file name ("deped-schools.csv" -> school), if exactly one does. */
function categoryFromName(fileName: string, categories: Category[]): string {
  const name = normalizeKey(fileName);
  const hits = categories.filter((c) => c.isActive && name.includes(c.code));
  return hits.length === 1 ? hits[0]!.code : '';
}

const KIND_RANK: Record<DatasetKind, number> = { boundaries: 0, population: 1, facilities: 2 };
const levelRank = (item: Item) => {
  const level = (item.level || item.check?.level) as BoundaryLevel | null;
  return level ? LEVEL_ORDER.indexOf(level) : LEVEL_ORDER.length;
};
/** Import order: boundaries from regions down to barangays, then population, then facilities. */
function importOrder(a: Item, b: Item): number {
  return (
    KIND_RANK[a.kind ?? 'facilities'] - KIND_RANK[b.kind ?? 'facilities'] ||
    levelRank(a) - levelRank(b) ||
    a.path.localeCompare(b.path, undefined, { numeric: true })
  );
}

/** Files from a drop, including the contents of dropped folders. */
async function filesFromDrop(dt: DataTransfer): Promise<{ file: File; path: string }[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e));
  if (!entries.length) return [...dt.files].map((file) => ({ file, path: file.name }));
  const out: { file: File; path: string }[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
      out.push({ file, path: `${prefix}${file.name}` });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      let batch: FileSystemEntry[];
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
      } while (batch.length);
    }
  };
  for (const entry of entries) await walk(entry, '');
  return out;
}

function ImportFlow({ onClose, dataset: fixed = null, kind: hint = null, onDone }: ImportDialogProps) {
  const { categories, groups: categoryGroups } = useCategories();
  const { data: list, mutate: refreshList } = useApi<{ data: Dataset[] }>('/datasets');
  const datasets = list?.data ?? [];

  const [step, setStep] = useState<'pick' | 'review' | 'run'>('pick');
  const [items, setItems] = useState<Item[]>([]);
  const [groupState, setGroupState] = useState<Partial<Record<DatasetKind, GroupState>>>({});
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'insert'>('skip');
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'uploaded'>('idle');
  const [jobIds, setJobIds] = useState<string[]>([]);
  const [confirmStop, setConfirmStop] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const stop = useRef(false);
  const doneCalled = useRef(false);

  useEffect(() => {
    // Set on every mount: React's Strict Mode unmounts and mounts once more in development.
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  /** React has no prop for folder pickers: set the attributes on whichever input is mounted. */
  const folderRef = (el: HTMLInputElement | null) => {
    folderInput.current = el;
    el?.setAttribute('webkitdirectory', '');
    el?.setAttribute('directory', '');
  };

  const update = (key: string, patch: Partial<Item>) => {
    if (alive.current) setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const inspect = (key: string, file: File, forced: DatasetKind | null) => {
    void inspectFile(file, { forced: fixed?.kind ?? forced, hint }).then((check) => {
      update(key, {
        check,
        kind: check.kind,
        status: check.error ? 'skipped' : 'ready',
        level: check.kind === 'boundaries' ? (check.level ?? '') : '',
        category: check.kind === 'facilities' ? categoryFromName(file.name, categories) : '',
        year: check.kind === 'population' ? '2024' : '',
      });
    });
  };

  const addFiles = (incoming: { file: File; path: string }[]) => {
    const known = new Set(items.map((i) => `${i.path}:${i.file.size}`));
    const fresh = incoming.filter(({ file, path }) => !file.name.startsWith('.') && !known.has(`${path}:${file.size}`));
    const room = MAX_FILES - items.length;
    setNotice(fresh.length > room ? `Up to ${MAX_FILES} files at a time: ${fresh.length - room} were left out.` : null);
    const added: Item[] = fresh.slice(0, Math.max(0, room)).map(({ file, path }, i) => ({
      key: `${Date.now()}-${i}-${path}`,
      file,
      path,
      check: null,
      kind: null,
      category: '',
      year: '',
      level: '',
      status: 'checking',
      progress: null,
      jobId: null,
      error: null,
    }));
    if (!added.length) return;
    setItems((prev) => [...prev, ...added]);
    setStep('review');
    for (const item of added) inspect(item.key, item.file, null);
  };

  const chooseKind = (key: string, kind: DatasetKind) => {
    const item = items.find((i) => i.key === key);
    if (!item) return;
    update(key, { status: 'checking', kind });
    inspect(key, item.file, kind);
  };

  const dropProps = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      void filesFromDrop(e.dataTransfer).then(addFiles);
    },
  };

  // ------------------------------------------------------------------ derived
  const checking = items.some((i) => i.status === 'checking');
  const importable = items.filter((i) => i.status !== 'checking' && i.status !== 'skipped' && i.kind).sort(importOrder);
  const undecided = items.filter((i) => i.status === 'ready' && !i.kind);
  const skipped = items.filter((i) => i.status === 'skipped');
  const kinds = KIND_ORDER.filter((k) => importable.some((i) => i.kind === k));

  const need = (i: Item): 'category' | 'level' | 'year' | null => {
    const c = i.check;
    if (!c?.columns || !i.kind) return null;
    const lacks = (id: FieldResult['id']) => Boolean(c.fields.find((f) => f.id === id && !f.column));
    if (i.kind === 'facilities' && lacks('category')) return 'category';
    if (i.kind === 'boundaries' && lacks('level')) return 'level';
    if (i.kind === 'population' && lacks('year')) return 'year';
    return null;
  };
  const unmet = (i: Item) => {
    const n = need(i);
    if (n === 'category') return !i.category;
    if (n === 'level') return !i.level;
    if (n === 'year') return !/^\d{4}$/.test(i.year) || Number(i.year) < 1900 || Number(i.year) > 2100;
    return false;
  };

  const suggestedName = (k: DatasetKind) => {
    const files = importable.filter((i) => i.kind === k);
    if (k === 'boundaries') {
      const levels = new Set(files.map((f) => f.level || f.check?.level || ''));
      const only = [...levels][0] as BoundaryLevel | '';
      return levels.size === 1 && only ? LEVEL_LABEL[only] : 'Administrative boundaries';
    }
    if (files.length === 1) return nameFromFile(files[0]!.file.name);
    return k === 'population' ? 'Population' : 'Facilities';
  };
  const group = (k: DatasetKind): GroupState => groupState[k] ?? { target: 'new', name: null, source: '', existingId: '' };
  const setGroup = (k: DatasetKind, patch: Partial<GroupState>) => setGroupState((s) => ({ ...s, [k]: { ...group(k), ...patch } }));
  const existingOf = (k: DatasetKind) => datasets.filter((d) => d.kind === k && !d.isDemo);
  const groupName = (k: DatasetKind) => (group(k).name ?? suggestedName(k)).trim();

  const firstUnmet = importable.find(unmet);
  const groupProblem = fixed
    ? null
    : kinds
        .map((k) => {
          const g = group(k);
          if (g.target === 'existing' && existingOf(k).length) return g.existingId ? null : `Choose the dataset for the ${KIND_INFO[k].title.toLowerCase()}`;
          return groupName(k).length >= 3 ? null : `Enter a name for the ${KIND_INFO[k].title.toLowerCase()} dataset`;
        })
        .find(Boolean);
  const NEED_TEXT = { category: 'Choose a category', level: 'Choose the level', year: 'Enter the census year' } as const;
  const blocker = !items.length
    ? 'Add the files to import'
    : checking
      ? 'Checking the files…'
      : undecided.length
        ? `Choose what ${undecided[0]!.file.name} contains`
        : !importable.length
          ? 'None of these files can be imported'
          : firstUnmet
            ? `${NEED_TEXT[need(firstUnmet)!]} for ${firstUnmet.file.name}`
            : (groupProblem ?? null);

  // ------------------------------------------------------------------ run
  const { data: jobsData, mutate: refreshJobs } = useApi<{ data: ImportJobSummary[] }>(jobIds.length ? `/import-jobs?ids=${jobIds.join(',')}` : null, {
    refreshInterval: (latest) =>
      phase === 'uploaded' && latest && latest.data.length === jobIds.length && latest.data.every((j) => j.status === 'completed' || j.status === 'failed') ? 0 : 1500,
  });
  const jobs = new Map((jobsData?.data ?? []).map((j) => [j.id, j]));
  const runItems = items.filter((i) => ['waiting', 'uploading', 'uploaded', 'failed', 'not-uploaded'].includes(i.status)).sort(importOrder);
  const jobOf = (i: Item) => (i.jobId ? jobs.get(i.jobId) : undefined);
  const settled = (i: Item) => i.status === 'failed' || i.status === 'not-uploaded' || ['completed', 'failed'].includes(jobOf(i)?.status ?? '');
  const finished = phase === 'uploaded' && runItems.every(settled);
  const queuedJobs = runItems.map(jobOf).filter((j): j is ImportJobSummary => j?.status === 'queued');

  useEffect(() => {
    if (!finished || doneCalled.current) return;
    doneCalled.current = true;
    void refreshList();
    onDone?.();
  }, [finished, onDone, refreshList]);

  const start = async () => {
    if (blocker) return;
    const ordered = importable;
    setError(null);
    setStep('run');
    setPhase('uploading');
    setItems((prev) => prev.map((i) => (ordered.some((o) => o.key === i.key) ? { ...i, status: 'waiting', progress: null, error: null, jobId: null } : i)));

    // 1. One dataset per kind (new, existing, or the one this window was opened for).
    const target: Partial<Record<DatasetKind, string>> = {};
    const created: string[] = [];
    try {
      for (const k of kinds) {
        const g = group(k);
        if (fixed) target[k] = fixed.id;
        else if (g.target === 'existing' && existingOf(k).length) target[k] = g.existingId;
        else {
          const r = await api<{ data: Dataset }>('/datasets', { method: 'POST', body: { name: groupName(k), kind: k, sourceName: g.source.trim() || null } });
          target[k] = r.data.id;
          created.push(r.data.id);
        }
      }
    } catch (err) {
      for (const id of created) await api(`/datasets/${id}`, { method: 'DELETE' }).catch(() => undefined);
      setError(errorMessage(err));
      setPhase('idle');
      setStep('review');
      setItems((prev) => prev.map((i) => (i.status === 'waiting' ? { ...i, status: 'ready' } : i)));
      return;
    }

    // 2. Upload in import order; the server queues and imports them one by one.
    const used = new Set<string>();
    for (const item of ordered) {
      if (!alive.current || stop.current) break;
      const datasetId = target[item.kind!]!;
      update(item.key, { status: 'uploading', progress: 0 });
      const form = new FormData();
      form.append('file', item.file);
      if (item.kind === 'facilities') {
        // Only for files without a category column (the row asks for it); otherwise the file decides.
        if (need(item) === 'category' && item.category) form.append('defaultCategory', item.category);
        form.append('duplicateStrategy', duplicateStrategy);
      }
      if (item.kind === 'population' && need(item) === 'year') form.append('year', item.year);
      if (item.kind === 'boundaries' && need(item) === 'level') form.append('defaultLevel', item.level);
      try {
        const r = await uploadForm<{ data: ImportJob }>(`/datasets/${datasetId}/imports`, form, (p) => update(item.key, { progress: p }));
        update(item.key, { status: 'uploaded', progress: 1, jobId: r.data.id });
        if (alive.current) setJobIds((prev) => [...prev, r.data.id]);
        used.add(datasetId);
      } catch (err) {
        update(item.key, { status: 'failed', error: errorMessage(err) });
      }
    }
    if (stop.current) setItems((prev) => prev.map((i) => (i.status === 'waiting' ? { ...i, status: 'not-uploaded' } : i)));
    // Nothing reached a new dataset: do not leave it empty.
    for (const id of created) if (!used.has(id)) await api(`/datasets/${id}`, { method: 'DELETE' }).catch(() => undefined);
    void refreshList();
    if (alive.current) {
      setPhase('uploaded');
      setConfirmStop(false);
    }
  };

  const cancelWaiting = async () => {
    await Promise.all(queuedJobs.map((j) => api(`/import-jobs/${j.id}/cancel`, { method: 'POST' }).catch(() => undefined)));
    void refreshJobs();
  };

  const requestClose = () => {
    if (phase === 'uploading') setConfirmStop(true);
    else onClose();
  };

  // ------------------------------------------------------------------ steps
  let title: string;
  let description: string | undefined;
  let body: ReactNode;
  let footer: ReactNode;
  const pickers = (
    <>
      <input
        ref={filesInput}
        type="file"
        multiple
        accept={(fixed ? ACCEPT[fixed.kind] : ALL_EXTENSIONS).join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-label="Data files"
        onChange={(e) => {
          const chosen = [...(e.target.files ?? [])].map((file) => ({ file, path: file.name }));
          e.target.value = '';
          addFiles(chosen);
        }}
      />
      <input
        ref={folderRef}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Data folder"
        onChange={(e) => {
          const chosen = [...(e.target.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
          e.target.value = '';
          addFiles(chosen);
        }}
      />
    </>
  );

  if (step === 'pick') {
    title = fixed ? `Import into “${fixed.name}”` : 'Import data';
    description = fixed ? KIND_INFO[fixed.kind].summary : 'One file, many files or a whole folder: GeoBayan sorts them out.';
    body = (
      <div className="space-y-5">
        {pickers}
        <div
          {...dropProps}
          className={clsx(
            'flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition',
            dragging ? 'border-brand-400 bg-brand-50/70' : 'border-stone-200 bg-sand-50/50',
          )}
        >
          <IconTile icon={<Upload />} accent="ocean" size="lg" />
          <p className="mt-3 text-sm font-semibold text-ink">Drop files or folders here</p>
          <p className="mt-1 text-xs text-stone-500">{(fixed ? ACCEPT[fixed.kind] : ALL_EXTENSIONS).join('  ·  ')}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button size="sm" icon={<FilePlus2 className="size-3.5" />} onClick={() => filesInput.current?.click()}>
              Choose files
            </Button>
            <Button size="sm" variant="secondary" icon={<FolderOpen className="size-3.5" />} onClick={() => folderInput.current?.click()}>
              Choose a folder
            </Button>
          </div>
        </div>

        {!fixed ? (
          <div>
            <p className="mb-2 text-[13px] font-semibold text-stone-700">Imported in this order, automatically</p>
            <ol className="grid gap-2 sm:grid-cols-3">
              {KIND_ORDER.map((k, i) => (
                <li key={k} className="flex items-center gap-3 rounded-2xl bg-surface p-3 ring-1 ring-inset ring-stone-200/80">
                  <IconTile icon={KIND_INFO[k].icon} accent={KIND_INFO[k].accent} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {i + 1}. {KIND_INFO[k].title}
                    </p>
                    <p className="truncate text-xs text-stone-500">{KIND_INFO[k].formats}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <FileHelp initial={fixed?.kind ?? hint ?? 'boundaries'} lockKind={fixed?.kind ?? null} />
      </div>
    );
    footer = (
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
    );
  } else if (step === 'review') {
    const counts = KIND_ORDER.filter((k) => importable.some((i) => i.kind === k)).map((k) => plural(importable.filter((i) => i.kind === k).length, KIND_NOUN[k]));
    title = fixed ? `Import into “${fixed.name}”` : `Import ${plural(importable.length || items.length, ['file', 'files'])}`;
    description = checking ? 'Checking the files…' : [...counts, skipped.length ? `${formatNumber(skipped.length)} skipped` : ''].filter(Boolean).join(' · ') || undefined;
    body = (
      <div className="space-y-5" {...dropProps}>
        {pickers}
        {error ? (
          <Alert tone="danger" title="The import did not start">
            {error}
          </Alert>
        ) : null}
        {notice ? <Alert tone="warning">{notice}</Alert> : null}
        {dragging ? <p className="rounded-xl bg-brand-50 px-3 py-2 text-center text-sm font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">Drop to add these files</p> : null}

        <section>
          <p className="mb-2 text-[13px] font-semibold text-stone-700">Files, in import order</p>
          <ul className="divide-y divide-sand-100 overflow-hidden rounded-2xl ring-1 ring-inset ring-stone-200/80">
            {[...importable, ...items.filter((i) => i.status === 'checking' || (i.status === 'ready' && !i.kind)), ...skipped].map((item) => (
              <FileRow
                key={item.key}
                item={item}
                position={importable.indexOf(item) + 1}
                need={need(item)}
                fixedKind={fixed?.kind ?? null}
                categories={categories}
                categoryGroups={categoryGroups}
                onKind={(k) => chooseKind(item.key, k)}
                onChange={(patch) => update(item.key, patch)}
                onRemove={() => setItems((prev) => prev.filter((i) => i.key !== item.key))}
                defaultOpen={items.length === 1}
              />
            ))}
          </ul>
        </section>

        {!fixed && kinds.length ? (
          <section className="space-y-3">
            <p className="text-[13px] font-semibold text-stone-700">Save to</p>
            {kinds.map((k) => {
              const g = group(k);
              const existing = existingOf(k);
              const count = importable.filter((i) => i.kind === k).length;
              return (
                <div key={k} className="space-y-3 rounded-2xl bg-sand-50/60 p-4 ring-1 ring-inset ring-sand-200/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <IconTile icon={KIND_INFO[k].icon} accent={KIND_INFO[k].accent} size="sm" />
                      {KIND_INFO[k].title}
                      <span className="font-normal text-stone-500">· {plural(count, ['file', 'files'])}</span>
                    </p>
                    {existing.length ? (
                      <Segmented
                        ariaLabel={`${KIND_INFO[k].title}: save to`}
                        value={g.target}
                        onChange={(v) => setGroup(k, { target: v })}
                        options={[
                          { value: 'new', label: 'New dataset' },
                          { value: 'existing', label: 'Add to existing' },
                        ]}
                      />
                    ) : null}
                  </div>
                  {g.target === 'existing' && existing.length ? (
                    <Select value={g.existingId} onChange={(e) => setGroup(k, { existingId: e.target.value })} aria-label={`${KIND_INFO[k].title} dataset`}>
                      <option value="">Choose a dataset</option>
                      {existing.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({formatNumber(d.recordCount)} records)
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Dataset name" htmlFor={`name-${k}`}>
                        <Input id={`name-${k}`} value={g.name ?? suggestedName(k)} maxLength={160} onChange={(e) => setGroup(k, { name: e.target.value })} />
                      </Field>
                      <Field label="Source" htmlFor={`source-${k}`} hint="Who made the data. Needed before publishing.">
                        <Input id={`source-${k}`} value={g.source} maxLength={200} placeholder={KIND_INFO[k].sourcePlaceholder} onChange={(e) => setGroup(k, { source: e.target.value })} />
                      </Field>
                    </div>
                  )}
                  {k === 'facilities' ? (
                    <Field label="Possible duplicates" hint="Same type, close together and a similar name." className="max-w-sm">
                      <Select value={duplicateStrategy} onChange={(e) => setDuplicateStrategy(e.target.value as 'skip' | 'insert')}>
                        <option value="skip">Skip them (recommended)</option>
                        <option value="insert">Import them anyway</option>
                      </Select>
                    </Field>
                  ) : null}
                </div>
              );
            })}
          </section>
        ) : null}
        {fixed && importable.some((i) => i.kind === 'facilities') ? (
          <Field label="Possible duplicates" hint="Same type, close together and a similar name." className="max-w-sm">
            <Select value={duplicateStrategy} onChange={(e) => setDuplicateStrategy(e.target.value as 'skip' | 'insert')}>
              <option value="skip">Skip them (recommended)</option>
              <option value="insert">Import them anyway</option>
            </Select>
          </Field>
        ) : null}
      </div>
    );
    footer = (
      <>
        <Button variant="ghost" icon={<FilePlus2 className="size-4" />} onClick={() => filesInput.current?.click()}>
          Add files
        </Button>
        <span className="mr-auto hidden self-center px-1 text-xs text-stone-500 sm:inline">{blocker}</span>
        <Button icon={<Upload className="size-4" />} disabled={Boolean(blocker)} onClick={() => void start()}>
          {importable.length > 1 ? `Import ${formatNumber(importable.length)} files` : 'Import'}
        </Button>
      </>
    );
  } else {
    const total = runItems.length;
    const uploaded = runItems.filter((i) => i.status === 'uploaded').length;
    const done = runItems.filter(settled).length;
    const ok = runItems.filter((i) => jobOf(i)?.status === 'completed').length;
    const running = runItems.map(jobOf).find((j) => j?.status === 'running');
    const fraction =
      phase === 'uploading' ? (uploaded / Math.max(total, 1)) * 0.5 : 0.5 + ((done + (running ? importShare(running) : 0)) / Math.max(total, 1)) * 0.5;
    title = finished ? 'Import finished' : phase === 'uploading' ? 'Uploading…' : 'Importing…';
    description = finished
      ? `${formatNumber(ok)} of ${plural(total, ['file', 'files'])} imported${total - ok ? `, ${formatNumber(total - ok)} not` : ''}`
      : phase === 'uploading'
        ? `Uploading file ${formatNumber(Math.min(uploaded + 1, total))} of ${formatNumber(total)}. Keep this window open until every file is uploaded.`
        : `${formatNumber(done)} of ${plural(total, ['file', 'files'])} done${running ? ` · now: ${running.fileName} · ${describeImport(running).text}` : ''}`;
    body = (
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="h-2 overflow-hidden rounded-full bg-sand-100" role="progressbar" aria-valuenow={Math.round(fraction * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Import progress">
            <div className={clsx('h-full rounded-full transition-[width] duration-500', finished ? 'bg-leaf-500' : 'bg-brand-500')} style={{ width: `${Math.round((finished ? 1 : fraction) * 100)}%` }} />
          </div>
          {phase === 'uploaded' && !finished ? (
            <p className="text-xs text-stone-500">All files are uploaded. You can close this window: the server keeps importing, and the Datasets page shows the progress.</p>
          ) : null}
        </div>
        {finished ? <Summary items={runItems} jobOf={jobOf} /> : null}
        <ul className="divide-y divide-sand-100 overflow-hidden rounded-2xl ring-1 ring-inset ring-stone-200/80">
          {runItems.map((item) => (
            <RunRow key={item.key} item={item} job={jobOf(item)} />
          ))}
        </ul>
      </div>
    );
    footer = confirmStop ? (
      <>
        <span className="mr-auto self-center text-sm text-stone-700">Stop now? Files not uploaded yet will not be imported.</span>
        <Button variant="secondary" onClick={() => setConfirmStop(false)}>
          Keep uploading
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            stop.current = true;
            setConfirmStop(false);
          }}
        >
          Stop
        </Button>
      </>
    ) : (
      <>
        {queuedJobs.length && phase === 'uploaded' ? (
          <Button variant="ghost" icon={<Ban className="size-4" />} onClick={() => void cancelWaiting()} className="mr-auto">
            Cancel {plural(queuedJobs.length, ['waiting file', 'waiting files'])}
          </Button>
        ) : null}
        <Button variant={finished ? 'primary' : 'secondary'} onClick={requestClose}>
          {finished ? 'Done' : 'Close'}
        </Button>
      </>
    );
  }

  return (
    <Dialog open onClose={requestClose} size="lg" title={title} description={description} footer={footer}>
      {body}
    </Dialog>
  );
}

// ---------------------------------------------------------------------- rows

function FileRow({
  item,
  position,
  need,
  fixedKind,
  categories,
  categoryGroups,
  onKind,
  onChange,
  onRemove,
  defaultOpen,
}: {
  item: Item;
  position: number;
  need: 'category' | 'level' | 'year' | null;
  fixedKind: DatasetKind | null;
  categories: Category[];
  categoryGroups: Group[];
  onKind: (k: DatasetKind) => void;
  onChange: (patch: Partial<Item>) => void;
  onRemove: () => void;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const c = item.check;
  const skipped = item.status === 'skipped';
  const level = (item.level || c?.level || null) as BoundaryLevel | null;
  const label = !item.kind ? null : item.kind === 'boundaries' ? (level ? LEVEL_LABEL[level] : 'Boundaries') : KIND_INFO[item.kind].title;
  const missingRequired = c?.fields.some((f) => !f.column && f.required && !f.option);
  const folder = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : null;

  return (
    <li className={clsx('px-3.5 py-3', skipped && 'bg-sand-50/60')}>
      <div className="flex items-center gap-3">
        <span className={clsx('w-6 shrink-0 text-right text-xs font-semibold tabular', skipped ? 'text-stone-300' : 'text-stone-400')}>{position > 0 ? position : '–'}</span>
        {item.kind ? <IconTile icon={KIND_INFO[item.kind].icon} accent={KIND_INFO[item.kind].accent} size="sm" /> : <IconTile icon={<CircleHelp />} accent="sand" size="sm" />}
        <div className="min-w-0 flex-1">
          <p className={clsx('truncate text-sm font-semibold', skipped ? 'text-stone-500' : 'text-ink')} title={item.path}>
            {item.file.name}
          </p>
          <p className="truncate text-xs text-stone-500">
            {formatBytes(item.file.size)}
            {folder ? ` · ${folder}` : ''}
          </p>
        </div>
        {item.status === 'checking' ? (
          <LoaderCircle className="size-4 shrink-0 animate-spin text-stone-400" aria-label="Checking" />
        ) : skipped ? (
          <Badge>Skipped</Badge>
        ) : !item.kind ? (
          <Select value="" onChange={(e) => onKind(e.target.value as DatasetKind)} className="w-40" aria-label={`What ${item.file.name} contains`}>
            <option value="">What is it?</option>
            {KIND_ORDER.map((k) => (
              <option key={k} value={k}>
                {KIND_INFO[k].title}
              </option>
            ))}
          </Select>
        ) : (
          <Badge tone={missingRequired || c?.warnings.length ? 'warning' : 'success'} icon={missingRequired || c?.warnings.length ? <CircleAlert className="size-3" aria-hidden /> : <Check className="size-3" aria-hidden />}>
            {label}
          </Badge>
        )}
        {c && !skipped && item.kind ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Details for ${item.file.name}`} className="rounded-full p-1 text-stone-400 transition hover:bg-sand-100 hover:text-ink">
            <ChevronDown className={clsx('size-4 transition', open && 'rotate-180')} />
          </button>
        ) : null}
        <button type="button" onClick={onRemove} aria-label={`Remove ${item.file.name}`} className="rounded-full p-1 text-stone-400 transition hover:bg-sand-100 hover:text-ink">
          <X className="size-4" />
        </button>
      </div>

      {skipped && c?.error ? <p className="mt-1.5 pl-9 text-xs text-stone-500">{c.error}</p> : null}
      {!skipped && item.kind && need ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-9">
          {need === 'category' ? (
            <>
              <span className="text-xs text-stone-600">No category column: every row gets</span>
              <CategorySelect categories={categories} groups={categoryGroups} value={item.category} onChange={(v) => onChange({ category: v })} allowEmpty placeholder="Choose a category" className="w-56" />
            </>
          ) : need === 'level' ? (
            <>
              <span className="text-xs text-stone-600">No level column: these shapes are</span>
              <Select value={item.level} onChange={(e) => onChange({ level: e.target.value })} className="w-56" aria-label="Level of the shapes">
                <option value="">Choose a level</option>
                {LEVEL_ORDER.map((l) => (
                  <option key={l} value={l}>
                    {LEVEL_LABEL[l]}
                  </option>
                ))}
              </Select>
            </>
          ) : (
            <>
              <span className="text-xs text-stone-600">No year column: census year</span>
              <Input type="number" min={1900} max={2100} value={item.year} onChange={(e) => onChange({ year: e.target.value })} className="w-28" aria-label="Census year" />
            </>
          )}
        </div>
      ) : null}
      {open && c && item.kind && !skipped ? (
        <div className="mt-2.5 space-y-2 pl-9">
          {c.fields.length ? (
            <ul aria-label="What the file provides" className="flex flex-wrap gap-1.5">
              {c.fields.map((f) => (
                <FieldChip key={f.id} field={f} />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-stone-500">The columns are checked during the import.</p>
          )}
          {c.warnings.map((w) => (
            <Alert key={w} tone="warning">
              {w}
            </Alert>
          ))}
          {fixedKind === null && !c.detected ? <p className="text-xs text-stone-500">The type was not recognised from the content; check it is right.</p> : null}
        </div>
      ) : null}
    </li>
  );
}

const CHIP = {
  found: { style: 'bg-leaf-50 text-leaf-700 ring-leaf-200', icon: <Check aria-hidden /> },
  option: { style: 'bg-sun-50 text-sun-700 ring-sun-200', icon: <CircleAlert aria-hidden /> },
  missing: { style: 'bg-coral-50 text-coral-700 ring-coral-200', icon: <X aria-hidden /> },
  optional: { style: 'bg-sand-100 text-stone-500 ring-sand-200', icon: <Minus aria-hidden /> },
} as const;

function FieldChip({ field }: { field: FieldResult }) {
  const state = field.column ? 'found' : !field.required ? 'optional' : field.option ? 'option' : 'missing';
  const note =
    state === 'found'
      ? field.column !== normalizeKey(field.label)
        ? field.column
        : null
      : state === 'option'
        ? 'set above'
        : state === 'optional'
          ? 'optional'
          : 'missing';
  return (
    <li className={clsx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset [&_svg]:size-3.5', CHIP[state].style)}>
      {CHIP[state].icon}
      {field.label}
      {note ? <span className="font-normal opacity-80">· {note}</span> : null}
    </li>
  );
}

function RunRow({ item, job }: { item: Item; job: ImportJobSummary | undefined }) {
  let icon: ReactNode;
  let text: ReactNode;
  if (item.status === 'waiting') {
    icon = <Clock className="size-4 text-stone-400" aria-hidden />;
    text = 'Waiting to upload';
  } else if (item.status === 'uploading') {
    icon = <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden />;
    text = `Uploading ${Math.round((item.progress ?? 0) * 100)}%`;
  } else if (item.status === 'not-uploaded') {
    icon = <Ban className="size-4 text-stone-400" aria-hidden />;
    text = 'Not uploaded';
  } else if (item.status === 'failed') {
    icon = <CircleX className="size-4 text-coral-600" aria-hidden />;
    text = <span className="text-coral-700">{item.error}</span>;
  } else if (!job || job.status === 'queued') {
    icon = <Clock className="size-4 text-brand-500" aria-hidden />;
    text = 'Uploaded, waiting its turn';
  } else if (job.status === 'running') {
    icon = <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden />;
    text = describeImport(job).text;
  } else if (job.status === 'failed') {
    const cancelled = job.errorMessage?.startsWith('Cancelled');
    icon = cancelled ? <Ban className="size-4 text-stone-400" aria-hidden /> : <CircleX className="size-4 text-coral-600" aria-hidden />;
    text = cancelled ? 'Cancelled' : <span className="text-coral-700">{job.errorMessage}</span>;
  } else {
    icon = <CircleCheck className="size-4 text-leaf-600" aria-hidden />;
    text = [
      `${formatNumber(job.insertedRows)} new`,
      job.updatedRows ? `${formatNumber(job.updatedRows)} updated` : null,
      job.duplicateRows ? `${formatNumber(job.duplicateRows)} duplicates skipped` : null,
      `${formatNumber(job.invalidRows)} rejected`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return (
    <li className="flex items-center gap-3 px-3.5 py-2.5">
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink" title={item.path}>
        {item.file.name}
      </span>
      <span className="max-w-[55%] truncate text-right text-xs text-stone-600">{text}</span>
    </li>
  );
}

/** Totals per dataset once everything has finished. */
function Summary({ items, jobOf }: { items: Item[]; jobOf: (i: Item) => ImportJobSummary | undefined }) {
  const byDataset = new Map<string, { name: string; kind: DatasetKind; files: number; added: number; updated: number; rejected: number; failed: number }>();
  for (const item of items) {
    const job = jobOf(item);
    if (!job) continue;
    const row = byDataset.get(job.datasetId) ?? { name: job.datasetName, kind: job.kind, files: 0, added: 0, updated: 0, rejected: 0, failed: 0 };
    row.files += 1;
    if (job.status === 'completed') {
      row.added += job.insertedRows;
      row.updated += job.updatedRows;
      row.rejected += job.invalidRows;
    } else if (!job.errorMessage?.startsWith('Cancelled')) row.failed += 1;
    byDataset.set(job.datasetId, row);
  }
  if (!byDataset.size) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {[...byDataset.entries()].map(([id, r]) => (
        <Link
          key={id}
          href={`/admin/datasets/${id}`}
          className="flex items-center gap-3 rounded-2xl bg-leaf-50/60 p-3 ring-1 ring-inset ring-leaf-100 transition hover:bg-leaf-50 hover:ring-leaf-200"
        >
          <IconTile icon={KIND_INFO[r.kind].icon} accent={KIND_INFO[r.kind].accent} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{r.name}</p>
            <p className="text-xs text-stone-600">
              {formatNumber(r.added + r.updated)} records from {plural(r.files, ['file', 'files'])}
              {r.rejected ? ` · ${formatNumber(r.rejected)} rejected` : ''}
              {r.failed ? ` · ${formatNumber(r.failed)} failed` : ''}
            </p>
          </div>
          <ExternalLink className="size-4 shrink-0 text-stone-400" aria-hidden />
        </Link>
      ))}
    </div>
  );
}

/** Column guide per kind on request, plus a sample file or where to get the data. */
function FileHelp({ initial, lockKind }: { initial: DatasetKind; lockKind: DatasetKind | null }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<DatasetKind>(lockKind ?? initial);
  const help = FORMAT_HELP[kind];
  return (
    <div className="rounded-2xl bg-sand-50/70 ring-1 ring-inset ring-sand-200/70">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-stone-700 hover:text-ink"
      >
        <CircleHelp className="size-4 shrink-0 text-brand-600" aria-hidden />
        What should the files look like?
        <ChevronDown className={clsx('ml-auto size-4 shrink-0 text-stone-400 transition', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <div className="space-y-3 border-t border-sand-200/70 px-4 py-3">
          {!lockKind ? (
            <Segmented
              ariaLabel="Kind of data"
              value={kind}
              onChange={setKind}
              options={KIND_ORDER.map((k) => ({ value: k, label: KIND_INFO[k].title }))}
            />
          ) : null}
          <dl className="space-y-2 text-sm">
            {help.rows.map(([column, text]) => (
              <div key={column} className="grid gap-x-3 sm:grid-cols-[11rem_1fr]">
                <dt className="font-mono text-xs leading-5 text-ink">{column}</dt>
                <dd className="text-stone-600">{text}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-stone-500">{help.note}</p>
          {hasSample(kind) ? (
            <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={() => downloadSample(kind)}>
              Sample CSV
            </Button>
          ) : kind === 'boundaries' ? (
            <a href={HDX_BOUNDARIES} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}>
              <ExternalLink className="size-3.5" aria-hidden />
              Official boundaries (HDX)
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
