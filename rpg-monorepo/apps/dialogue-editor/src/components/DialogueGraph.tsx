'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import type {
  Connection,
  Edge,
  Node,
  NodeChange,
  NodeProps,
  OnNodesChange,
} from '@xyflow/react';

import type { DialogueNodeDef } from '@sylvie/types';

import type { DialogueIssue } from '@/lib/dialogue-model';
import {
  buildDialogueEdges,
  conditionSummary,
  outgoingPorts,
  resolveLayout,
} from '@/lib/dialogue-model';
import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

import '@xyflow/react/dist/style.css';

interface DialogueNodeData extends Record<string, unknown> {
  nodeId: string;
  node: DialogueNodeDef;
  entry: boolean;
  speaker: string;
  issues: DialogueIssue[];
  previewing: boolean;
}

type DialogueFlowNode = Node<DialogueNodeData, 'dialogueNode'>;

const EDGE_COLORS = {
  next: '#79c0ff',
  fallback: '#e6b450',
  choice: '#7ee787',
} as const;

const NODE_TYPES = { dialogueNode: DialogueNodeCard };

function truncate(text: string, max = 38): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function DialogueNodeCard({ data, selected }: NodeProps<DialogueFlowNode>) {
  const { node } = data;
  const ports = outgoingPorts(node);
  const errors = data.issues.filter((issue) => issue.severity === 'error').length;
  const warnings = data.issues.length - errors;

  return (
    <div
      className={`dialogue-node${selected ? ' selected' : ''}${
        data.entry ? ' entry' : ''
      }${data.previewing ? ' previewing' : ''}${
        errors > 0 ? ' has-errors' : warnings > 0 ? ' has-warnings' : ''
      }`}
    >
      <Handle type="target" position={Position.Left} id="target" className="node-target" />
      <div className="node-header">
        <span className="node-id">{data.nodeId}</span>
        <span className="node-badges">
          {data.entry ? <em className="node-badge entry-badge">ENTRY</em> : null}
          {node.condition ? <em className="node-badge condition">条件</em> : null}
          {node.effects && node.effects.length > 0 ? (
            <em className="node-badge effect">效果 {node.effects.length}</em>
          ) : null}
          {errors > 0 ? <em className="node-badge error">{errors}</em> : null}
          {warnings > 0 ? <em className="node-badge warning">{warnings}</em> : null}
        </span>
      </div>
      <div className="node-speaker">
        {data.speaker || node.speaker || '旁白'}
        {node.portrait ? <span> · {node.portrait}</span> : null}
      </div>
      <div className="node-text">{node.text || '（空文本）'}</div>
      {node.tags && node.tags.length > 0 ? (
        <div className="node-tags">
          {node.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      ) : null}
      {node.condition ? (
        <div className="node-condition">◇ {conditionSummary(node.condition)}</div>
      ) : null}
      <div className="node-ports">
        {ports.map((port) => (
          <div className={`node-port-row ${port.kind}`} key={port.handle}>
            <span>{truncate(port.label, 30)}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={port.handle}
              className={`node-source ${port.kind}`}
            />
          </div>
        ))}
        {ports.length === 0 ? <div className="node-port-end">对话结束</div> : null}
      </div>
    </div>
  );
}

function DialogueGraphInner({ editor }: { editor: DialogueEditorApi }) {
  const { fitView, getViewport, setCenter } = useReactFlow();
  const dialogue = editor.activeDialogue;
  const [nodeSizes, setNodeSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const positionsRef = useRef(editor.graphPositions);
  const fallbackPositionsRef = useRef<Record<string, { x: number; y: number }>>({});

  const fallbackPositions = useMemo(
    () => (dialogue ? resolveLayout(dialogue) : {}),
    [dialogue],
  );

  positionsRef.current = editor.graphPositions;
  fallbackPositionsRef.current = fallbackPositions;

  useEffect(() => {
    setNodeSizes({});
  }, [dialogue?.id]);

  const nodes = useMemo<DialogueFlowNode[]>(() => {
    if (!dialogue) {
      return [];
    }
    return Object.entries(dialogue.nodes).map(([nodeId, node]) => ({
      id: nodeId,
      type: 'dialogueNode' as const,
      position: editor.graphPositions[nodeId] ??
        fallbackPositions[nodeId] ?? { x: 120, y: 120 },
      measured: nodeSizes[nodeId],
      selected: editor.selectedNodeId === nodeId,
      data: {
        nodeId,
        node,
        entry: dialogue.entry === nodeId,
        speaker: node.speaker ?? dialogue.speaker ?? '',
        issues: editor.issuesByNode.get(nodeId) ?? [],
        previewing: editor.previewNodeId === nodeId,
      },
    }));
  }, [
    dialogue,
    editor.graphPositions,
    editor.issuesByNode,
    editor.previewNodeId,
    editor.selectedNodeId,
    fallbackPositions,
    nodeSizes,
  ]);

  const edges = useMemo<Edge[]>(() => {
    if (!dialogue) {
      return [];
    }
    return buildDialogueEdges(dialogue).map((edge) => {
      const color = EDGE_COLORS[edge.kind];
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        type: 'smoothstep',
        label: truncate(edge.label, 22),
        animated: editor.previewNodeId === edge.source,
        style: {
          stroke: color,
          strokeWidth: edge.kind === 'next' ? 1.8 : 1.5,
          strokeDasharray: edge.kind === 'fallback' ? '6 4' : undefined,
        },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
        labelStyle: { fill: color, fontSize: 10, fontWeight: 600 },
        labelBgStyle: { fill: '#0e131b', fillOpacity: 0.92 },
        labelBgPadding: [5, 3] as [number, number],
        labelBgBorderRadius: 4,
      };
    });
  }, [dialogue, editor.previewNodeId]);

  const onNodesChange = useCallback<OnNodesChange<DialogueFlowNode>>(
    (changes: NodeChange<DialogueFlowNode>[]) => {
      const next = { ...editor.graphPositions };
      let changed = false;
      let dimensionsChanged = false;
      const nextSizes = { ...nodeSizes };
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          next[change.id] = { ...change.position };
          changed = true;
        }
        if (change.type === 'dimensions' && change.dimensions) {
          const previous = nextSizes[change.id];
          if (
            !previous ||
            previous.width !== change.dimensions.width ||
            previous.height !== change.dimensions.height
          ) {
            nextSizes[change.id] = { ...change.dimensions };
            dimensionsChanged = true;
          }
        }
      }
      if (changed) {
        editor.setGraphPositions(next);
      }
      if (dimensionsChanged) {
        setNodeSizes(nextSizes);
      }
    },
    [editor, nodeSizes],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const sourceHandle = connection.sourceHandle;
      if (!connection.source || !connection.target || !sourceHandle) {
        return;
      }
      editor.updateNode(connection.source, (node) => {
        if (sourceHandle === 'next') {
          node.next = connection.target;
        } else if (sourceHandle === 'fallback') {
          node.fallback = connection.target;
        } else if (sourceHandle.startsWith('choice-')) {
          const index = Number(sourceHandle.slice('choice-'.length));
          const choice = node.choices?.[index];
          if (choice) {
            choice.next = connection.target;
          }
        }
      });
    },
    [editor],
  );

  const dialogueId = dialogue?.id;
  const entryId = dialogue?.entry;

  useEffect(() => {
    if (!dialogueId || !entryId) {
      return undefined;
    }
    const position =
      positionsRef.current[entryId] ?? fallbackPositionsRef.current[entryId];
    if (!position) {
      const handle = window.setTimeout(() => {
        void fitView({ padding: 0.22, maxZoom: 1.05, duration: 260 });
      }, 60);
      return () => window.clearTimeout(handle);
    }
    const handle = window.setTimeout(() => {
      void setCenter(position.x + 150, position.y + 110, {
        zoom: 0.72,
        duration: 300,
      });
    }, 60);
    return () => window.clearTimeout(handle);
  }, [dialogueId, entryId, fitView, setCenter]);

  useEffect(() => {
    const nodeId = editor.previewNodeId;
    if (!nodeId) {
      return undefined;
    }
    const position = positionsRef.current[nodeId] ?? fallbackPositionsRef.current[nodeId];
    if (!position) {
      return undefined;
    }
    const handle = window.setTimeout(() => {
      void setCenter(position.x + 150, position.y + 110, {
        zoom: getViewport().zoom,
        duration: 320,
      });
    }, 30);
    return () => window.clearTimeout(handle);
  }, [editor.previewNodeId, getViewport, setCenter]);

  if (!dialogue) {
    return <div className="graph-empty">选择或新建一个对话开始编辑</div>;
  }

  return (
    <div className="dialogue-graph">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onConnect={onConnect}
        onNodeClick={(_, node) => editor.selectNode(node.id)}
        onPaneClick={() => editor.selectNode(null)}
        onNodeDragStart={() => editor.beginNodeDrag()}
        onNodeDragStop={() => editor.commitGraphPositions()}
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.22, maxZoom: 1.05 }}
        minZoom={0.15}
        maxZoom={2.2}
        snapToGrid
        snapGrid={[20, 20]}
        proOptions={{ hideAttribution: false }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color="#253041"
        />
        <MiniMap
          pannable={false}
          zoomable={false}
          nodeStrokeWidth={2}
          nodeColor={(node) => {
            const data = node.data as DialogueNodeData;
            if (data.issues.some((issue) => issue.severity === 'error')) {
              return '#ff7b72';
            }
            if (data.entry) {
              return '#e6b450';
            }
            return '#35526f';
          }}
          maskColor="rgba(5, 8, 13, 0.72)"
        />
        <Controls showInteractive={false} />
        <Panel position="top-left" className="graph-panel">
          <button type="button" className="graph-action" onClick={() => editor.addNode()}>
            + 节点
          </button>
          <button
            type="button"
            className="graph-action"
            onClick={() => {
              editor.autoArrange();
              window.setTimeout(() => {
                void fitView({ padding: 0.22, duration: 260 });
              }, 30);
            }}
          >
            自动排列
          </button>
          <button
            type="button"
            className="graph-action"
            onClick={() => void fitView({ padding: 0.22, duration: 260 })}
          >
            全览
          </button>
          <span className="graph-tip">拖动右侧端口连接节点</span>
        </Panel>
      </ReactFlow>
    </div>
  );
}

export function DialogueGraph({ editor }: { editor: DialogueEditorApi }) {
  return (
    <ReactFlowProvider>
      <DialogueGraphInner editor={editor} />
    </ReactFlowProvider>
  );
}
