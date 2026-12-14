import { DataEditor } from '@/components/DataEditor';
import { loadEditorContext } from '@/lib/server-content';
import { isTableKind } from '@/lib/table-model';
import type { TableKind } from '@/lib/table-model';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const [context, params] = await Promise.all([loadEditorContext(), searchParams]);
  const tables = context.tables;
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
      initialVersion={context.version}
      initialKind={kind}
      initialSelected={selected}
      references={context.references}
      usageIndex={context.usageIndex}
      resources={context.resources}
    />
  );
}
