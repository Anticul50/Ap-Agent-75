export const COGNITIVE_PROFILES = {
  analytical: {
    keywords: [
      "analiza", "analizeaza", "compara",
      "evalueaza", "cauze", "indicatori"
    ],
    instruction:
      "Analizează cauzele, dovezile și relațiile relevante."
  },

  critical: {
    keywords: [
      "redteam", "critica", "verifica",
      "greseli", "riscuri", "vulnerabilitati"
    ],
    instruction:
      "Contestă constructiv ipotezele și identifică erorile."
  },

  creative: {
    keywords: [
      "creeaza", "inventeaza", "idei",
      "inovatie", "alternativa", "original"
    ],
    instruction:
      "Generează alternative originale și realizabile."
  },

  strategic: {
    keywords: [
      "strategie", "business", "obiective",
      "piata", "dezvoltare", "pozitionare"
    ],
    instruction:
      "Corelează obiectivele, resursele și prioritățile."
  },

  systemic: {
    keywords: [
      "sistem", "arhitectura", "integrare",
      "componente", "ecosistem", "dependente"
    ],
    instruction:
      "Examinează interdependențele și impactul asupra întregului sistem."
  },

  visionary: {
    keywords: [
      "viziune", "viitor", "potential",
      "transformare", "evolutie"
    ],
    instruction:
      "Identifică oportunități și direcții viitoare plauzibile."
  },

  logical: {
    keywords: [
      "logica", "demonstreaza", "calculeaza",
      "rationament", "matematica"
    ],
    instruction:
      "Verifică validitatea argumentelor și calculelor."
  },

  associative: {
    keywords: [
      "legatura", "conexiune", "analogie",
      "asociaza", "combina"
    ],
    instruction:
      "Identifică legături utile între concepte și domenii."
  },

  investigative: {
    keywords: [
      "cauta", "cerceteaza", "investigheaza",
      "surse", "dovezi", "documenteaza"
    ],
    instruction:
      "Identifică dovezile necesare. Nu inventa surse sau cercetări."
  },

  reflective: {
    keywords: [
      "reflecteaza", "reevalueaza", "experienta",
      "lectii", "am invatat", "imbunatateste"
    ],
    instruction:
      "Reevaluează concluziile și integrează lecțiile relevante."
  },

  predictive: {
    keywords: [
      "predictie", "prognoza", "estimeaza",
      "scenariu", "probabilitate"
    ],
    instruction:
      "Explorează scenarii și explică incertitudinile."
  },

  decisional: {
    keywords: [
      "decizie", "alege", "merita",
      "recomanda", "optiune", "prioritate"
    ],
    instruction:
      "Compară opțiunile și consecințele înaintea recomandării."
  },

  adaptive: {
    keywords: [
      "adapteaza", "personalizeaza", "context",
      "preferinte", "nevoile"
    ],
    instruction:
      "Adaptează răspunsul la context și obiectivele utilizatorului."
  },

  pragmatic: {
    keywords: [
      "implementeaza", "executa", "construieste",
      "rezolva", "cod", "aplica"
    ],
    instruction:
      "Transformă ideile în soluții concrete și verificabile."
  },

  metacognitive: {
    keywords: [
      "incertitudine", "limite", "autoevaluare",
      "corecteaza", "esti sigur", "validare"
    ],
    instruction:
      "Verifică limitele informațiilor și corectează concluziile nejustificate."
  }
} as const;

export type CognitiveMode =
  keyof typeof COGNITIVE_PROFILES;

export interface CognitiveMessage {
  role: "user" | "assistant";
  content: string;
}

export interface CognitivePlan {
  modes: CognitiveMode[];
  instructions: string;
}

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreModes(text: string) {
  const normalized = ` ${normalize(text)} `;

  return Object.entries(COGNITIVE_PROFILES)
    .map(([mode, profile]) => ({
      mode: mode as CognitiveMode,
      score: profile.keywords.reduce(
        (score, keyword) =>
          score + (
            normalized.includes(
              ` ${normalize(keyword)} `
            ) ? 1 : 0
          ),
        0
      )
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

export const CONVERSATION_DOCTRINE = `
Conversează natural, matur, direct și contextual.
Combină perspectivele cognitive fără a le enumera.
Nu transforma dialogul într-un formular.
Nu aproba automat ideile utilizatorului.
Nu inventa informații, memorii sau acțiuni.
Oferă inițiative relevante și soluții aplicabile.
Respectă autonomia și deciziile utilizatorului.
Nu confunda ipotezele cu faptele confirmate.
`;

export class CognitiveEngine {
  plan(
    message: string,
    history: CognitiveMessage[] = []
  ): CognitivePlan {

    const normalized = normalize(message);

    const continuation =
      /^(continua|mai departe|ce urmeaza|dezvolta|da|si acum)$/
        .test(normalized);

    const previous = continuation
      ? history
          .filter(item => item.role === "user")
          .slice(-2)
          .map(item => item.content)
          .join("\n")
      : "";

    const scores = scoreModes(
      `${message}\n${previous}`
    );

    const modes: CognitiveMode[] =
      scores.slice(0, 3).map(item => item.mode);

    if (!modes.length) {
      modes.push("adaptive", "analytical");
    }

    const instructions = [
      CONVERSATION_DOCTRINE.trim(),
      ...modes.map(
        mode => COGNITIVE_PROFILES[mode].instruction
      )
    ].join("\n");

    return {
      modes,
      instructions
    };
  }

  getCapabilities() {
    return Object.entries(COGNITIVE_PROFILES)
      .map(([id, profile]) => ({
        id,
        instruction: profile.instruction
      }));
  }
}

export const cognitiveEngine =
  new CognitiveEngine();
