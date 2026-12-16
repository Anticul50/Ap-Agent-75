import { assign, createActor, createMachine, type ActorRefFrom } from "xstate";

export type VoiceMachineStateName =
  | "idle"
  | "wake_armed"
  | "listening"
  | "processing"
  | "speaking"
  | "interrupted"
  | "live_active"
  | "reconnecting"
  | "error";

export interface VoiceMachineContext {
  wakeWordEnabled: boolean;
  continuousConversation: boolean;
  externalMicBusy: boolean;
  lastSpeechEndedAt: number;
  echoCooldownMs: number;
  reconnectAttempt: number;
  maxReconnectAttempts: number;
  turnCount: number;
  lastWakeKeyword: string | null;
  lastError: string | null;
}

export type VoiceMachineEvent =
  | { type: "SET_CONFIG"; wakeWordEnabled?: boolean; continuousConversation?: boolean; externalMicBusy?: boolean }
  | { type: "ARM_WAKE" }
  | { type: "DISARM_WAKE" }
  | { type: "WAKE_TRIGGERED"; keyword: string; now?: number }
  | { type: "START_LISTENING" }
  | { type: "STOP_LISTENING" }
  | { type: "CANCEL_LISTENING" }
  | { type: "PROCESS_COMPLETE"; hasAudioReply: boolean }
  | { type: "START_SPEAKING" }
  | { type: "FINISH_SPEAKING"; now?: number }
  | { type: "INTERRUPT_SPEECH"; resumeListening?: boolean; now?: number }
  | { type: "START_LIVE" }
  | { type: "LIVE_CONNECTED" }
  | { type: "LIVE_DISCONNECTED"; canReconnect?: boolean }
  | { type: "STOP_LIVE"; now?: number }
  | { type: "ERROR"; message: string }
  | { type: "RESET" };

export function isEchoCooldownActive(
  lastSpeechEndedAt: number,
  echoCooldownMs: number,
  now = Date.now()
): boolean {
  if (!lastSpeechEndedAt) return false;
  return now - lastSpeechEndedAt < echoCooldownMs;
}

export const voiceSessionMachine = createMachine({
  id: "apVoiceSession",
  initial: "idle",
  types: {} as {
    context: VoiceMachineContext;
    events: VoiceMachineEvent;
  },
  context: {
    wakeWordEnabled: true,
    continuousConversation: true,
    externalMicBusy: false,
    lastSpeechEndedAt: 0,
    echoCooldownMs: 650,
    reconnectAttempt: 0,
    maxReconnectAttempts: 2,
    turnCount: 0,
    lastWakeKeyword: null,
    lastError: null,
  },
  on: {
    SET_CONFIG: {
      actions: assign(({ context, event }) => ({
        wakeWordEnabled: event.wakeWordEnabled ?? context.wakeWordEnabled,
        continuousConversation: event.continuousConversation ?? context.continuousConversation,
        externalMicBusy: event.externalMicBusy ?? context.externalMicBusy,
      })),
    },
    RESET: {
      target: ".idle",
      actions: assign({
        lastError: null,
        reconnectAttempt: 0,
      }),
    },
    ERROR: {
      target: ".error",
      actions: assign(({ event }) => ({
        lastError: event.message,
      })),
    },
  },
  states: {
    idle: {
      on: {
        ARM_WAKE: {
          target: "wake_armed",
          guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
        },
        START_LISTENING: {
          target: "listening",
          guard: ({ context }) => !context.externalMicBusy,
        },
        START_SPEAKING: {
          target: "speaking",
        },
        START_LIVE: {
          target: "live_active",
          actions: assign({ reconnectAttempt: 0, lastError: null }),
        },
      },
    },
    wake_armed: {
      on: {
        DISARM_WAKE: {
          target: "idle",
        },
        WAKE_TRIGGERED: {
          target: "listening",
          guard: ({ context, event }) =>
            context.wakeWordEnabled &&
            !context.externalMicBusy &&
            !isEchoCooldownActive(context.lastSpeechEndedAt, context.echoCooldownMs, event.now),
          actions: assign(({ event }) => ({
            lastWakeKeyword: event.keyword,
            lastError: null,
          })),
        },
        START_LISTENING: {
          target: "listening",
          guard: ({ context }) => !context.externalMicBusy,
        },
        START_SPEAKING: {
          target: "speaking",
        },
        START_LIVE: {
          target: "live_active",
          actions: assign({ reconnectAttempt: 0, lastError: null }),
        },
      },
    },
    listening: {
      on: {
        STOP_LISTENING: {
          target: "processing",
          actions: assign(({ context }) => ({
            turnCount: context.turnCount + 1,
          })),
        },
        CANCEL_LISTENING: [
          {
            target: "wake_armed",
            guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
          },
          { target: "idle" },
        ],
        INTERRUPT_SPEECH: {
          target: "listening",
        },
        START_LIVE: {
          target: "live_active",
          actions: assign({ reconnectAttempt: 0 }),
        },
      },
    },
    processing: {
      on: {
        PROCESS_COMPLETE: [
          {
            target: "speaking",
            guard: ({ event }) => event.hasAudioReply,
          },
          {
            target: "wake_armed",
            guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
          },
          { target: "idle" },
        ],
        START_SPEAKING: {
          target: "speaking",
        },
        CANCEL_LISTENING: [
          {
            target: "wake_armed",
            guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
          },
          { target: "idle" },
        ],
      },
    },
    speaking: {
      on: {
        FINISH_SPEAKING: [
          {
            target: "listening",
            guard: ({ context }) => context.continuousConversation && !context.externalMicBusy,
            actions: assign(({ event }) => ({
              lastSpeechEndedAt: event.now ?? Date.now(),
            })),
          },
          {
            target: "wake_armed",
            guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
            actions: assign(({ event }) => ({
              lastSpeechEndedAt: event.now ?? Date.now(),
            })),
          },
          {
            target: "idle",
            actions: assign(({ event }) => ({
              lastSpeechEndedAt: event.now ?? Date.now(),
            })),
          },
        ],
        INTERRUPT_SPEECH: [
          {
            target: "interrupted",
            actions: assign(({ event }) => ({
              lastSpeechEndedAt: event.now ?? Date.now(),
            })),
          },
        ],
        START_LISTENING: {
          target: "listening",
          actions: assign({
            lastSpeechEndedAt: () => Date.now(),
          }),
        },
      },
    },
    interrupted: {
      on: {
        START_LISTENING: {
          target: "listening",
          guard: ({ context }) => !context.externalMicBusy,
        },
        ARM_WAKE: {
          target: "wake_armed",
          guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
        },
        DISARM_WAKE: {
          target: "idle",
        },
      },
    },
    live_active: {
      on: {
        LIVE_DISCONNECTED: [
          {
            target: "reconnecting",
            guard: ({ context, event }) =>
              Boolean(event.canReconnect) && context.reconnectAttempt < context.maxReconnectAttempts,
            actions: assign(({ context }) => ({
              reconnectAttempt: context.reconnectAttempt + 1,
            })),
          },
          {
            target: "wake_armed",
            guard: ({ context }) => context.wakeWordEnabled,
            actions: assign(({ event: _e }) => ({
              externalMicBusy: false,
              lastSpeechEndedAt: Date.now(),
            })),
          },
          {
            target: "idle",
            actions: assign({
              externalMicBusy: false,
              lastSpeechEndedAt: () => Date.now(),
            }),
          },
        ],
        STOP_LIVE: [
          {
            target: "wake_armed",
            guard: ({ context }) => context.wakeWordEnabled,
            actions: assign(({ event }) => ({
              externalMicBusy: false,
              lastSpeechEndedAt: event.now ?? Date.now(),
            })),
          },
          {
            target: "idle",
            actions: assign(({ event }) => ({
              externalMicBusy: false,
              lastSpeechEndedAt: event.now ?? Date.now(),
            })),
          },
        ],
      },
    },
    reconnecting: {
      on: {
        LIVE_CONNECTED: {
          target: "live_active",
          actions: assign({ reconnectAttempt: 0, lastError: null }),
        },
        LIVE_DISCONNECTED: {
          target: "idle",
          actions: assign({ externalMicBusy: false }),
        },
        STOP_LIVE: {
          target: "idle",
          actions: assign({ externalMicBusy: false }),
        },
      },
    },
    error: {
      on: {
        START_LISTENING: {
          target: "listening",
          guard: ({ context }) => !context.externalMicBusy,
          actions: assign({ lastError: null }),
        },
        ARM_WAKE: {
          target: "wake_armed",
          guard: ({ context }) => context.wakeWordEnabled && !context.externalMicBusy,
          actions: assign({ lastError: null }),
        },
        START_LIVE: {
          target: "live_active",
          actions: assign({ lastError: null, reconnectAttempt: 0 }),
        },
      },
    },
  },
});

export type VoiceSessionActor = ActorRefFrom<typeof voiceSessionMachine>;

export interface VoiceController {
  readonly actor: VoiceSessionActor;
  getStateName(): VoiceMachineStateName;
  getContext(): VoiceMachineContext;
  canTriggerWakeWord(now?: number): boolean;
  send(event: VoiceMachineEvent): VoiceMachineStateName;
  stop(): void;
}

export function createVoiceController(initial?: Partial<VoiceMachineContext>): VoiceController {
  const actor = createActor(voiceSessionMachine);
  actor.start();
  if (initial) {
    actor.send({
      type: "SET_CONFIG",
      wakeWordEnabled: initial.wakeWordEnabled,
      continuousConversation: initial.continuousConversation,
      externalMicBusy: initial.externalMicBusy,
    });
  }

  return {
    actor,
    getStateName: () => actor.getSnapshot().value as VoiceMachineStateName,
    getContext: () => actor.getSnapshot().context,
    canTriggerWakeWord: (now = Date.now()) => {
      const snap = actor.getSnapshot();
      const state = snap.value as VoiceMachineStateName;
      const ctx = snap.context;
      if (state !== "wake_armed" && state !== "idle") return false;
      if (!ctx.wakeWordEnabled || ctx.externalMicBusy) return false;
      return !isEchoCooldownActive(ctx.lastSpeechEndedAt, ctx.echoCooldownMs, now);
    },
    send: (event: VoiceMachineEvent) => {
      actor.send(event);
      return actor.getSnapshot().value as VoiceMachineStateName;
    },
    stop: () => {
      actor.stop();
    },
  };
}
