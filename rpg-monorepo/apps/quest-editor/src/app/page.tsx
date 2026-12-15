import path from 'node:path';

import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';

import { QuestEditor } from '@/components/QuestEditor';
import {
  buildQuestFlow,
  buildQuestReferences,
  buildQuestTimeline,
  loadQuests,
} from '@/lib/server-content';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Page({ searchParams }: PageProps) {
  const project = resolveEditorProject();
  const [loaded, contentResult, params] = await Promise.all([
    loadQuests(project),
    loadEditorContent(project),
    searchParams,
  ]);
  const content = contentResult.content;
  const requestedId = typeof params.id === 'string' ? params.id : '';
  const references = buildQuestReferences(loaded.quests, content);
  const flowReport = buildQuestFlow(loaded.quests, content);
  const timeline = buildQuestTimeline(loaded.quests, content);
  const dataFilePath = path
    .relative(project.repoRoot, projectDataFile(project, 'quests.json'))
    .split(path.sep)
    .join('/');
  const initialLoadWarnings = [
    ...new Set([...loaded.warnings, ...contentResult.warnings]),
  ];
  return (
    <QuestEditor
      initialQuests={loaded.quests}
      initialVersion={loaded.version}
      initialLoadIssues={loaded.issues}
      initialLoadWarnings={initialLoadWarnings}
      references={references}
      initialSelected={requestedId && loaded.quests[requestedId] ? requestedId : undefined}
      flow={flowReport.index}
      flowDiagnostics={flowReport.diagnostics}
      timeline={timeline}
      projectName={project.meta.name}
      dataFilePath={dataFilePath}
    />
  );
}
