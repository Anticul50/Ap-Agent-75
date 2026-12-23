/**
 * AP OPEN ECOSYSTEM — Local-First Yjs Bridge to AP Personal Knowledge Workspace
 *
 * Allows any pillar (EUR-Lex/TED/data.gov.ro findings, WCAG 2.2 audits,
 * calendar notes, LLM briefs, CRM summaries) to be persisted cleanly into
 * `.ap-agent-data/ap-knowledge-workspace.yjs.json`.
 */

import fs from "node:fs";
import path from "node:path";
import * as Y from "yjs";
import type { WorkspaceDocument, WorkspaceTask } from "../ap-knowledge-workspace/contracts";
import type { WorkspaceBridgeSavedRef } from "./contracts";

const DATA_DIR = path.resolve(process.cwd(), ".ap-agent-data");
const PKW_YJS_FILE = path.join(DATA_DIR, "ap-knowledge-workspace.yjs.json");

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function saveNoteToKnowledgeWorkspace(input: {
  title: string;
  heading: string;
  summary: string;
  details: string;
  tags: string[];
  space?: "personal" | "profesional";
  createTaskTitle?: string;
  taskPriority?: "scăzută" | "medie" | "ridicată";
}): WorkspaceBridgeSavedRef {
  const ydoc = new Y.Doc();
  let prevRevision = 0;

  try {
    if (fs.existsSync(PKW_YJS_FILE)) {
      const existing = JSON.parse(fs.readFileSync(PKW_YJS_FILE, "utf-8"));
      prevRevision = Number(existing?.revision || 0);
      if (typeof existing?.stateBase64 === "string" && existing.stateBase64.length > 0) {
        Y.applyUpdate(ydoc, new Uint8Array(Buffer.from(existing.stateBase64, "base64")));
      }
    }
  } catch {
    // Initialize fresh Yjs doc if none exists yet
  }

  const docsMap = ydoc.getMap<string>("pkw_documents");
  const tasksMap = ydoc.getMap<string>("pkw_tasks");
  const nodesMap = ydoc.getMap<string>("pkw_concept_nodes");

  const now = new Date().toISOString();
  const docId = createId("doc");
  const taskId = input.createTaskTitle ? createId("task") : undefined;

  const doc: WorkspaceDocument = {
    id: docId,
    title: input.title.slice(0, 180),
    space: input.space || "profesional",
    projectId: null,
    tags: input.tags.slice(0, 8),
    linkedDocIds: [],
    createdAt: now,
    updatedAt: now,
    blocks: [
      {
        id: createId("blk"),
        type: "heading",
        text: input.heading.slice(0, 300),
        createdAt: now,
        source: "manual",
      },
      {
        id: createId("blk"),
        type: "paragraph",
        text: input.summary.slice(0, 4000),
        createdAt: now,
        source: "manual",
      },
      {
        id: createId("blk"),
        type: "callout",
        text: input.details.slice(0, 8000),
        createdAt: now,
        source: "manual",
      },
    ],
  };

  ydoc.transact(() => {
    docsMap.set(docId, JSON.stringify(doc));
    nodesMap.set(
      `node-${docId}`,
      JSON.stringify({
        id: `node-${docId}`,
        label: doc.title,
        kind: "document",
        documentId: docId,
        x: 160 + (docsMap.size % 5) * 210,
        y: 120 + Math.floor(docsMap.size / 5) * 140,
      })
    );

    if (taskId && input.createTaskTitle) {
      const task: WorkspaceTask = {
        id: taskId,
        title: input.createTaskTitle.slice(0, 200),
        projectId: null,
        documentId: docId,
        space: input.space || "profesional",
        priority: input.taskPriority || "medie",
        status: "de_facut",
        dueDate: now.slice(0, 10),
        source: "manual",
        createdAt: now,
        updatedAt: now,
      };
      tasksMap.set(taskId, JSON.stringify(task));
    }
  });

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const encoded = Buffer.from(Y.encodeStateAsUpdate(ydoc)).toString("base64");
  fs.writeFileSync(
    PKW_YJS_FILE,
    JSON.stringify(
      {
        schema: "APS-PKW-YJS-v1",
        revision: prevRevision + 1,
        updatedAt: now,
        stateBase64: encoded,
      },
      null,
      2
    ),
    "utf-8"
  );

  return {
    docId,
    taskId,
    title: doc.title,
    savedAt: now,
  };
}
