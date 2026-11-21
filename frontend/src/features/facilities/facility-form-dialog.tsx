'use client';

import { Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useState, type FormEvent } from 'react';
import { CategorySelect } from '@/components/category-select';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, STATUS_LABEL } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { FacilityDetail, FacilityStatus } from '@/lib/types';

const LocationPickerMap = dynamic(() => import('./location-picker-map'), { ssr: false, loading: () => <LoadingBlock className="h-64" /> });

interface FormState {
  name: string;
  categoryCode: string;
  status: FacilityStatus;
  capacity: string;
  address: string;
  lat: string;
  lon: string;
  isVerified: boolean;
}

const EMPTY: FormState = { name: '', categoryCode: '', status: 'operational', capacity: '', address: '', lat: '', lon: '', isVerified: false };

/** Add (id = null) or edit a facility. */
export function FacilityFormDialog({ open, id, onClose, onSaved }: { open: boolean; id: number | null; onClose: () => void; onSaved: () => void }) {
  const { can } = useAuth();
  const { notify } = useToast();
  const { categories, groups } = useCategories();
  const { data } = useApi<{ data: FacilityDetail }>(open && id ? `/facilities/${id}` : null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editable = can('planner');

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (!id) setForm(EMPTY);
  }, [open, id]);

  useEffect(() => {
    const f = data?.data;
    if (!f || f.id !== id) return;
    setForm({
      name: f.name ?? '',
      categoryCode: f.categoryCode,
      status: f.status,
      capacity: f.capacity === null ? '' : String(f.capacity),
      address: f.address ?? '',
      lat: String(f.lat),
      lon: String(f.lon),
      isVerified: f.isVerified,
    });
  }, [data, id]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const lat = Number(form.lat);
  const lon = Number(form.lon);
  const point = form.lat && form.lon && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!point) {
      setError('Set the location by clicking the map or entering coordinates.');
      return;
    }
    setBusy(true);
    setError(null);
    const body = {
      name: form.name,
      categoryCode: form.categoryCode,
      status: form.status,
      capacity: form.capacity === '' ? null : Number(form.capacity),
      address: form.address || null,
      lat: point.lat,
      lon: point.lon,
      isVerified: form.isVerified,
    };
    try {
      if (id) await api(`/facilities/${id}`, { method: 'PATCH', body });
      else await api('/facilities', { method: 'POST', body });
      notify(id ? 'Facility updated' : 'Facility added');
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const f = data?.data;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={id ? 'Facility details' : 'Add a facility'}
      description={id && f ? `${f.datasetName ?? 'No dataset'} · source ${f.source}${f.sourceId ? ` (${f.sourceId})` : ''} · updated ${formatDate(f.updatedAt)}` : 'Facilities added here go to the "Manual entries" dataset.'}
      footer={
        <>
          {id && editable ? (
            <Button variant="ghost" className="mr-auto text-red-700" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            {editable ? 'Cancel' : 'Close'}
          </Button>
          {editable ? (
            <Button type="submit" form="facility-form" loading={busy}>
              {id ? 'Save changes' : 'Add facility'}
            </Button>
          ) : null}
        </>
      }
    >
      {id && !f ? (
        <LoadingBlock />
      ) : (
        <form id="facility-form" onSubmit={submit}>
          <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2">
            {error ? <Alert tone="danger" className="sm:col-span-2">{error}</Alert> : null}
            <Field label="Name" className="sm:col-span-2">
              <Input required minLength={2} value={form.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="Category">
              <CategorySelect categories={categories} groups={groups} value={form.categoryCode} onChange={(v) => set('categoryCode', v)} />
            </Field>
            <Field label="Operational status">
              <Select value={form.status} onChange={(e) => set('status', e.target.value as FacilityStatus)}>
                {Object.entries(STATUS_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Input value={form.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <Field label="Capacity" hint="Beds, classrooms or evacuees, depending on the category.">
              <Input type="number" min={0} value={form.capacity} onChange={(e) => set('capacity', e.target.value)} />
            </Field>
            <div className="flex items-end pb-2">
              <Checkbox label="Verified in the field by the LGU" checked={form.isVerified} onChange={(e) => set('isVerified', e.target.checked)} />
            </div>
            <Field label="Latitude">
              <Input inputMode="decimal" required value={form.lat} onChange={(e) => set('lat', e.target.value)} placeholder="14.5995" />
            </Field>
            <Field label="Longitude">
              <Input inputMode="decimal" required value={form.lon} onChange={(e) => set('lon', e.target.value)} placeholder="120.9842" />
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-1 text-[13px] font-medium text-stone-700">Location {editable ? '(click the map to move it)' : ''}</p>
              {open ? (
                <LocationPickerMap
                  point={point}
                  onPick={(p) => {
                    if (!editable) return;
                    set('lat', p.lat.toFixed(6));
                    set('lon', p.lon.toFixed(6));
                  }}
                />
              ) : null}
              {f ? (
                <p className="mt-1 text-xs text-stone-500">
                  Assigned to: {[f.barangayName && `Brgy. ${f.barangayName}`, f.municipalityName, f.provinceName].filter(Boolean).join(', ') || 'no barangay boundary at this point'}
                </p>
              ) : null}
            </div>
          </fieldset>
        </form>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title="Delete facility?"
        confirmLabel="Delete"
        message={<p>This removes {f?.name ?? 'this facility'} from GeoBayan. Re-importing its source file may add it again.</p>}
        onConfirm={async () => {
          try {
            await api(`/facilities/${id}`, { method: 'DELETE' });
            notify('Facility deleted');
            onSaved();
            onClose();
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        }}
      />
    </Dialog>
  );
}
