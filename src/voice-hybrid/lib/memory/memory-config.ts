export const MEMORY_CONFIG = {
  databaseName: "ap-voice-memory",
  schemaVersion: 2,
  stores: {
    memories: "memories",
    metadata: "metadata",
  },
  defaultConfidence: 0.7,
  maxContentLength: 16000,
  maxContextLength: 4000,
  maxTagsPerRecord: 24,
  maxSearchResults: 50,
  localOnly: true,
  cloudSync: false,
  autoMemorizeDefault: false,
  globalStopEnabled: true,
} as const;
