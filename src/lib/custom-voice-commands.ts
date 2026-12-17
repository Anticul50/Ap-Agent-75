/**
 * Custom Voice Commands Model & Built-in Presets for AP Agent.
 * Allows users to define custom voice triggers (exact, contains, regex)
 * and associate actions (TTS speech, prompt dispatch, task/reminder creation, view navigation).
 */

export type VoiceTriggerMatchType = "contains" | "exact" | "regex";

export type CustomActionType =
  | "speak_text"
  | "execute_prompt"
  | "add_task"
  | "add_reminder"
  | "navigate_view"
  | "composite";

export interface CustomVoiceCommandAction {
  type: CustomActionType;
  payload: {
    speakText?: string;
    prompt?: string;
    taskTitle?: string;
    taskCategory?: "Muncă" | "Personal" | "Sănătate" | "Sistem";
    taskPriority?: "ridicată" | "medie" | "scăzută";
    reminderMinutes?: number;
    reminderTitle?: string;
    targetView?: string;
  };
}

export interface CustomVoiceCommand {
  id: string;
  title: string;
  description?: string;
  triggerPhrase: string;
  aliases: string[];
  matchType: VoiceTriggerMatchType;
  category: "Productivitate" | "Control Sistem" | "Rutine" | "Automatizare B2B" | "Personal";
  action: CustomVoiceCommandAction;
  active: boolean;
  executionCount: number;
  lastTriggeredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_CUSTOM_VOICE_COMMANDS: CustomVoiceCommand[] = [
  {
    id: "cvc-office-arrival",
    title: "Sosire la Birou",
    description: "Salut vocal personalizat și declanșare automată a sintezei de dimineață.",
    triggerPhrase: "sunt la birou",
    aliases: ["am ajuns la birou", "intru la birou", "start birou"],
    matchType: "contains",
    category: "Productivitate",
    action: {
      type: "composite",
      payload: {
        speakText: "Bună dimineața, CJ! Bine ai venit la birou. Rulez imediat sinteza operațională de azi.",
        prompt: "Fă-mi briefingul: rezumatul sarcinilor prioritare, mementourilor și alertelor pentru azi.",
      },
    },
    active: true,
    executionCount: 0,
    createdAt: "2026-04-01T08:00:00.000Z",
    updatedAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "cvc-conference-mode",
    title: "Mod Conferință",
    description: "Confirmare vocală discretă și redirecționare spre ecranul de conversație.",
    triggerPhrase: "mod conferință",
    aliases: ["începe conferința", "profil ședință", "mod sedinta"],
    matchType: "contains",
    category: "Control Sistem",
    action: {
      type: "composite",
      payload: {
        speakText: "Mod conferință activat. Alertele sonore sunt silențioase, iar ecranul rămâne pregătit pentru notițe.",
        targetView: "chat",
      },
    },
    active: true,
    executionCount: 0,
    createdAt: "2026-04-01T08:00:00.000Z",
    updatedAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "cvc-hunter-scan",
    title: "Scanare Companii Legea 448",
    description: "Deschide modulul AP Hunter și inițiază analiza companiilor mari pentru parteneriate UPA.",
    triggerPhrase: "scanează companii mari",
    aliases: ["caută companii legea 448", "deschide hunter companii", "verifică firme upa"],
    matchType: "contains",
    category: "Automatizare B2B",
    action: {
      type: "composite",
      payload: {
        speakText: "Deschid modulul AP Hunter pentru analiza companiilor cu peste 50 de salariați.",
        targetView: "hunter",
        prompt: "Caută companii eligibile pentru Legea 448/2006 cu peste 50 de salariați pentru oferta UPA.",
      },
    },
    active: true,
    executionCount: 0,
    createdAt: "2026-04-01T08:00:00.000Z",
    updatedAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "cvc-coffee-break",
    title: "Pauză de Cafea",
    description: "Confirmă vocal pauza și setează un memento automat peste 15 minute.",
    triggerPhrase: "iau o pauză",
    aliases: ["pauză de cafea", "pauză 15 minute", "merg la cafea"],
    matchType: "contains",
    category: "Personal",
    action: {
      type: "composite",
      payload: {
        speakText: "Pauză de 15 minute înregistrată. Îți voi aminti când este timpul să revii la birou.",
        reminderMinutes: 15,
        reminderTitle: "Final pauză de cafea - revenire la priorități",
      },
    },
    active: true,
    executionCount: 0,
    createdAt: "2026-04-01T08:00:00.000Z",
    updatedAt: "2026-04-01T08:00:00.000Z",
  },
  {
    id: "cvc-urgent-audit",
    title: "Audit Blocaje Critice",
    description: "Identifică imediat sarcinile blocate și propune planul de deblocare.",
    triggerPhrase: "raport de urgență",
    aliases: ["ce este blocat", "verifică blocajele", "audit priorități"],
    matchType: "contains",
    category: "Productivitate",
    action: {
      type: "execute_prompt",
      payload: {
        speakText: "Verific sarcinile blocate din sistem și generez soluțiile de deblocare.",
        prompt: "Verifică imediat toate sarcinile cu status 'Blocată' și oferă-mi soluții de depășire a blocajului.",
      },
    },
    active: true,
    executionCount: 0,
    createdAt: "2026-04-01T08:00:00.000Z",
    updatedAt: "2026-04-01T08:00:00.000Z",
  },
];
