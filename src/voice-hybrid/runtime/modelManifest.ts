import raw from './modelManifest.generated.json';

export type ModelGroup = 'asr' | 'tts';

export interface ModelFile {
  id: string;
  group: ModelGroup;
  fileName: string;
  url: string;
  sizeBytes: number;
  sha256: string;
}

export interface ModelManifest {
  version: string;
  files: ModelFile[];
}

export const MODEL_MANIFEST = raw as ModelManifest;

export function getModelFile(id: string): ModelFile {
  const f = MODEL_MANIFEST.files.find((x) => x.id === id);
  if (!f) throw new Error(`Model necunoscut în manifest: ${id}`);
  return f;
}

export function filesInGroup(group: ModelGroup): ModelFile[] {
  return MODEL_MANIFEST.files.filter((f) => f.group === group);
}

export function groupSizeBytes(group?: ModelGroup): number {
  return MODEL_MANIFEST.files
    .filter((f) => !group || f.group === group)
    .reduce((a, f) => a + f.sizeBytes, 0);
}
