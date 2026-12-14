import { DataEditor } from '@/components/DataEditor';
import {
  DATA_REFERENCES,
  DATA_RESOURCES,
  DATA_USAGE_INDEX,
  loadTables,
} from '@/lib/server-content';
import { isTableKind } from '@/lib/table-model';
import type { TableKind } from '@/lib/table-model';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [tables, params] = await Promise.all([loadTables(), searchParams]);
  const requestedKind = typeof params.kind === 'string' ? params.kind : '';
  const kind: TableKind = isTableKind(requestedKind) ? requestedKind : 'items';
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const selected =
    requestedId && tables[kind][requestedId]
      ? requestedId
      : (Object.keys(tables[kind])[0] ?? '');

  return (
    <DataEditor
      initialTables={tables}
      initialKind={kind}
      initialSelected={selected}
      references={DATA_REFERENCES}
      usageIndex={DATA_USAGE_INDEX}
      resources={DATA_RESOURCES}
    />
  );
}
