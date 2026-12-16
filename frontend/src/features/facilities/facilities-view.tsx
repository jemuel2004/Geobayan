'use client';

import { BadgeCheck, MapPin, Plus, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { CategorySelect } from '@/components/category-select';
import { groupIcon } from '@/components/map/groups';
import { FacilityStatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { Checkbox, Input, Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { qs, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, STATUS_LABEL } from '@/lib/format';
import { useCategories, useDebounced } from '@/lib/hooks';
import type { FacilityListItem, Paged } from '@/lib/types';
import { FacilityFormDialog } from './facility-form-dialog';

const PAGE_SIZE = 25;

export function FacilitiesView() {
  const params = useSearchParams();
  const { can } = useAuth();
  const { categories, groups } = useCategories();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [verified, setVerified] = useState(params.get('verified') ?? '');
  const [unassigned, setUnassigned] = useState(params.get('unassigned') === 'true');
  const [unnamed, setUnnamed] = useState(params.get('unnamed') === 'true');
  const [area, setArea] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<number | 'new' | null>(params.get('edit') ? Number(params.get('edit')) : null);
  const q = useDebounced(search.trim(), 300);

  useEffect(() => setPage(1), [q, category, status, verified, unassigned, unnamed, area]);

  const { data, error, isLoading, isValidating, mutate } = useApi<Paged<FacilityListItem>>(
    `/facilities${qs({ q, categories: category || undefined, status, verified, unassigned: unassigned || undefined, unnamed: unnamed || undefined, area, page, pageSize: PAGE_SIZE, sort: 'name' })}`,
  );

  return (
    <div>
      <PageHeader
        title="Facilities"
        description="Review, correct and verify facility records."
        icon={<MapPin />}
        actions={
          can('planner') ? (
            <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
              Add facility
            </Button>
          ) : null
        }
      />
      <Card className="mb-4 space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name" className="pl-9" aria-label="Search by name" />
          </div>
          <CategorySelect categories={categories} groups={groups} value={category} onChange={setCategory} placeholder="All categories" allowEmpty className="w-full sm:w-56" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full min-[380px]:w-[calc(50%-0.25rem)] sm:w-44" aria-label="Status">
            <option value="">Any status</option>
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          <Select value={verified} onChange={(e) => setVerified(e.target.value)} className="w-full min-[380px]:w-[calc(50%-0.25rem)] sm:w-40" aria-label="Verification">
            <option value="">Verified or not</option>
            <option value="true">Verified</option>
            <option value="false">Not verified</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 sm:gap-y-3">
          <AreaPicker value={area} onChange={setArea} nationalLabel="All regions" />
          <Checkbox label="Not assigned to a barangay" checked={unassigned} onChange={(e) => setUnassigned(e.target.checked)} />
          <Checkbox label="Without a name" checked={unnamed} onChange={(e) => setUnnamed(e.target.checked)} />
        </div>
      </Card>

      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      <Card className={isValidating ? 'is-refreshing overflow-hidden' : 'overflow-hidden'}>
        {isLoading && !data ? (
          <LoadingBlock />
        ) : !data?.data.length ? (
          <EmptyState icon={<MapPin />} title="No facilities match these filters" />
        ) : (
          <>
            <DataTable
              rows={data.data}
              rowKey={(f) => f.id}
              onRowClick={(f) => setEditing(f.id)}
              columns={[
                {
                  key: 'name',
                  header: 'Name',
                  render: (f) => (
                    <span className="flex items-center gap-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-coral-50 text-coral-600 ring-1 ring-inset ring-coral-100 [&_svg]:size-4">
                        {groupIcon(f.groupCode)}
                      </span>
                      <span className="max-sm:min-w-36">
                        <span className="flex items-center gap-1.5 font-semibold text-ink">
                          {f.name ?? <span className="font-normal italic text-stone-400">Unnamed</span>}
                          {f.isVerified ? <BadgeCheck className="size-4 shrink-0 text-leaf-600" aria-label="Verified" /> : null}
                        </span>
                        <span className="block text-xs text-stone-500 sm:hidden">{f.categoryName}</span>
                      </span>
                    </span>
                  ),
                },
                { key: 'category', header: 'Category', className: 'max-sm:hidden', render: (f) => f.categoryName },
                { key: 'status', header: 'Status', render: (f) => <FacilityStatusBadge status={f.status} /> },
                {
                  key: 'location',
                  header: 'Barangay / City',
                  render: (f) =>
                    f.barangayName ? (
                      <span>
                        {f.barangayName}
                        <span className="text-stone-500"> · {f.municipalityName}</span>
                      </span>
                    ) : (
                      <span className="text-sun-700">Not assigned</span>
                    ),
                },
                { key: 'source', header: 'Source', render: (f) => <span className="text-stone-600">{f.source}</span> },
                { key: 'updated', header: 'Updated', render: (f) => <span className="whitespace-nowrap text-stone-600">{formatDate(f.updatedAt, false)}</span> },
              ]}
            />
            <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>

      <FacilityFormDialog
        open={editing !== null}
        id={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={() => void mutate()}
      />
    </div>
  );
}
