import { DataEditor } from '@/components/DataEditor';
import { DATA_REFERENCES, loadTables } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const tables = await loadTables();
  return <DataEditor initialTables={tables} references={DATA_REFERENCES} />;
}
