'use client';

import clsx from 'clsx';
import { Eye, EyeOff, Pencil, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import type { Dataset } from '@/lib/types';
import { DatasetFormDialog } from './dataset-form-dialog';
import { ImportDialog } from './import-dialog';

/** Edit / import / publish / delete buttons, shown according to the user's role. `compact`: table rows (icon-only Delete). */
export function DatasetActions({
  dataset,
  onChanged,
  onDeleted,
  compact = false,
}: {
  dataset: Dataset;
  onChanged: () => void;
  onDeleted?: () => void;
  compact?: boolean;
}) {
  const { can } = useAuth();
  const { notify } = useToast();
  const [upload, setUpload] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Details window: plain edit, or opened by Publish on a dataset without a source (publishes after saving). */
  const [editing, setEditing] = useState<'edit' | 'publish' | null>(null);

  const setPublished = async (published: boolean) => {
    await api(`/datasets/${dataset.id}/${published ? 'publish' : 'unpublish'}`, { method: 'POST' });
    notify(published ? 'Dataset published to the public portal' : 'Dataset hidden from the public portal');
  };

  const togglePublish = async () => {
    // A dataset needs its source before it can be published (license attribution): ask for it right away.
    if (!dataset.isPublished && !dataset.sourceName) {
      setEditing('publish');
      return;
    }
    setBusy(true);
    try {
      await setPublished(!dataset.isPublished);
      onChanged();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const editButton = can('planner') ? (
    <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing('edit')} title="Name, source, license and attribution">
      {compact ? 'Edit' : 'Edit details'}
    </Button>
  ) : null;

  return (
    // No wrapping in table rows: the column then gets the width of the whole button row.
    <div className={clsx('flex items-center gap-1.5', compact ? 'flex-nowrap' : 'flex-wrap')}>
      {compact ? null : editButton}
      {can('planner') ? (
        <Button size="sm" variant="secondary" icon={<Upload className="size-3.5" />} onClick={() => setUpload(true)} title="Import files into this dataset">
          {compact ? 'Import' : 'Import files'}
        </Button>
      ) : null}
      {can('admin') ? (
        <Button
          size="sm"
          variant="secondary"
          loading={busy}
          icon={dataset.isPublished ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          onClick={togglePublish}
        >
          {dataset.isPublished ? 'Unpublish' : 'Publish'}
        </Button>
      ) : null}
      {compact ? editButton : null}
      {can('planner') && (!dataset.isPublished || can('admin')) ? (
        <Button
          size="sm"
          variant="ghost"
          icon={<Trash2 className="size-3.5" />}
          onClick={() => setConfirmDelete(true)}
          aria-label={`Delete ${dataset.name}`}
          title={compact ? 'Delete' : undefined}
          className={compact ? 'px-2' : undefined}
        >
          {compact ? null : 'Delete'}
        </Button>
      ) : null}
      <DatasetFormDialog
        open={editing !== null}
        dataset={dataset}
        publishAfterSave={editing === 'publish'}
        onClose={() => setEditing(null)}
        onSaved={async () => {
          if (editing === 'publish') await setPublished(true);
          else notify('Dataset details saved');
          onChanged();
        }}
      />
      <ImportDialog
        open={upload}
        dataset={dataset}
        onClose={() => {
          setUpload(false);
          onChanged();
        }}
        onDone={onChanged}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title="Delete dataset?"
        confirmLabel="Delete dataset"
        message={
          dataset.isDemo ? (
            <p>
              This permanently deletes the synthetic demo dataset <strong>{dataset.name}</strong> and its{' '}
              {formatNumber(dataset.recordCount)} records.
            </p>
          ) : dataset.kind === 'boundaries' ? (
            <p>
              The dataset record is removed but its {formatNumber(dataset.recordCount)} boundaries are kept, because facilities and
              analyses depend on them.
            </p>
          ) : (
            <p>
              This permanently deletes <strong>{dataset.name}</strong> and its {formatNumber(dataset.recordCount)} {dataset.kind === 'facilities' ? 'facilities' : 'population records'}.
            </p>
          )
        }
        onConfirm={async () => {
          try {
            await api(`/datasets/${dataset.id}`, { method: 'DELETE' });
            notify('Dataset deleted');
            onDeleted?.();
            onChanged();
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        }}
      />
    </div>
  );
}
