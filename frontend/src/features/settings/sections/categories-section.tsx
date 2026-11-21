'use client';

import { Save } from 'lucide-react';
import { useState } from 'react';
import { groupIcon } from '@/components/map/groups';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { LoadingBlock } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { InfoTip } from '@/components/ui/info-tip';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { Category } from '@/lib/types';
import { ReadOnlyNotice } from '../settings-form';

function CategoryEditor({ c, editable, onSaved }: { c: Category; editable: boolean; onSaved: () => void }) {
  const { notify } = useToast();
  const [radius, setRadius] = useState(String(c.serviceRadiusM));
  const [ppf, setPpf] = useState(c.populationPerFacility ? String(c.populationPerFacility) : '');
  const [active, setActive] = useState(c.isActive);
  const [busy, setBusy] = useState(false);
  const dirty = radius !== String(c.serviceRadiusM) || ppf !== (c.populationPerFacility ? String(c.populationPerFacility) : '') || active !== c.isActive;

  const save = async () => {
    setBusy(true);
    try {
      await api(`/categories/${c.code}`, {
        method: 'PATCH',
        body: { serviceRadiusM: Number(radius), populationPerFacility: ppf ? Number(ppf) : null, isActive: active },
      });
      notify(`${c.name} updated`);
      onSaved();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="number" min={50} max={200000} step={50} value={radius} onChange={(e) => setRadius(e.target.value)} disabled={!editable} className="w-28" aria-label={`${c.name} service radius in meters`} />
      <Input type="number" min={1} value={ppf} onChange={(e) => setPpf(e.target.value)} disabled={!editable} placeholder="None" className="w-28" aria-label={`${c.name} people per facility`} />
      <Switch label={<span className="sr-only">{c.name} active</span>} checked={active} onChange={setActive} disabled={!editable} />
      {editable && dirty ? (
        <Button size="sm" onClick={save} loading={busy} icon={<Save className="size-3.5" />}>
          Save
        </Button>
      ) : null}
    </div>
  );
}

export function CategoriesSection() {
  const { can } = useAuth();
  const editable = can('admin');
  const { categories, isLoading, mutate } = useCategories();
  if (isLoading && !categories.length) return <LoadingBlock />;

  return (
    <div>
      {!editable ? <ReadOnlyNotice /> : null}
      <Card className="overflow-hidden">
        <CardHeader
          title={
            <span className="inline-flex items-center gap-1.5">
              Facility categories
              <InfoTip label="About these values">
                Service radius drives coverage analysis; people per facility drives supply and shortfall. Review them against current DOH, DepEd,
                BFP, PNP and DILG standards.
              </InfoTip>
            </span>
          }
          subtitle="Radius (m) · people per facility · active"
        />
        <DataTable
          rows={categories}
          rowKey={(c) => c.code}
          columns={[
            {
              key: 'name',
              header: 'Category',
              render: (c) => (
                <div className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ube-50 text-ube-600 ring-1 ring-inset ring-ube-100 [&_svg]:size-4">
                    {groupIcon(c.groupCode)}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{c.name}</p>
                    <p className="text-xs text-stone-500">{c.groupName}</p>
                  </div>
                </div>
              ),
            },
            { key: 'count', header: 'Facilities', align: 'right', render: (c) => formatNumber(c.facilityCount ?? 0) },
            {
              key: 'edit',
              header: 'Radius · per facility · active',
              render: (c) => <CategoryEditor key={`${c.code}:${c.serviceRadiusM}:${c.populationPerFacility}:${c.isActive}`} c={c} editable={editable} onSaved={() => void mutate()} />,
            },
          ]}
        />
      </Card>
    </div>
  );
}
