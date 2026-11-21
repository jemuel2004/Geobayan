'use client';

import { History, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { qs, useApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import type { Paged } from '@/lib/types';

interface AuditRow {
  id: number;
  user_email: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

const PAGE = 50;

export function AuditView() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim(), 300);
  useEffect(() => setPage(1), [q]);
  const { data, error, isLoading, isValidating } = useApi<Paged<AuditRow>>(`/audit-logs${qs({ q, page, pageSize: PAGE })}`);

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Sign-ins, imports, publishing and edits."
        icon={<History />}
        accent="sand"
        actions={
          <div className="relative w-72 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user, record or details" className="pl-9" aria-label="Search" />
          </div>
        }
      />
      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      <Card className={isValidating ? 'is-refreshing overflow-hidden' : 'overflow-hidden'}>
        {isLoading && !data ? (
          <LoadingBlock />
        ) : (
          <>
            <DataTable
              dense
              rows={data?.data ?? []}
              rowKey={(r) => r.id}
              columns={[
                { key: 'time', header: 'When', render: (r) => <span className="whitespace-nowrap text-stone-600">{formatDate(r.created_at)}</span> },
                { key: 'user', header: 'User', render: (r) => r.user_email ?? 'system' },
                { key: 'action', header: 'Action', render: (r) => <Badge tone={r.action.includes('delete') ? 'danger' : r.action.includes('publish') ? 'brand' : 'neutral'}>{r.action}</Badge> },
                { key: 'entity', header: 'Record', render: (r) => (r.entity_type ? `${r.entity_type} ${r.entity_id ?? ''}` : '—') },
                {
                  key: 'details',
                  header: 'Details',
                  render: (r) => <code className="block max-w-md truncate text-xs text-stone-500" title={JSON.stringify(r.details)}>{Object.keys(r.details).length ? JSON.stringify(r.details) : ''}</code>,
                },
              ]}
            />
            <Pagination page={page} pageSize={PAGE} total={data?.total ?? 0} onPage={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
