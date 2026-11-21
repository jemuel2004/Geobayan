'use client';

import clsx from 'clsx';
import { Eye, EyeOff, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import type { Dataset } from '@/lib/types';
import { ImportDialog } from './import-dialog';

/** Import / publish / delete buttons, shown according to the user's role. `compact`: icon-only Delete (table rows). */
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

  const togglePublish = async () => {
    setBusy(true);
    try {
      await api(`/datasets/${dataset.id}/${dataset.isPublished ? 'unpublish' : 'publish'}`, { method: 'POST' });
      notify(dataset.isPublished ? 'Dataset hidden from the public portal' : 'Dataset published to the public portal');
      onChanged();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    // No wrapping in table rows: the column then gets the width of the whole button row.
    <div className={clsx('flex items-center gap-1.5', compact ? 'flex-nowrap' : 'flex-wrap')}>
      {can('planner') ? (
        <Button size="sm" variant="secondary" icon={<Upload className="size-3.5" />} onClick={() => setUpload(true)}>
          Import files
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
