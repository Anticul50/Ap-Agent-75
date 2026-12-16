/**
 * Google Agent Development Kit (ADK) for Kotlin & LiteRT-LM Android Bridge.
 *
 * Implements the ADK Kotlin v2.0.0 architecture for the Access Power (AP) Agent:
 * - LlmAgent definition (Identity, instructions, tools, sub-agents)
 * - Agent2Agent (A2A) protocol for communication between AP Hunter, AP Agency, AP Events, AP Studio
 * - Tool definitions with input schemas (@Tool equivalent)
 * - LiteRT-LM on-device model configuration for Samsung Galaxy A34
 * - Code generation of production Kotlin sources for Gradle Android build
 *
 * References:
 * - https://github.com/google/adk-kotlin
 * - google-adk-kotlin-core:2.0.0
 * - google-adk-kotlin-litertlm:2.0.0
 * - google-adk-kotlin-a2a:2.0.0
 */

export interface AdkToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string; description: string; required?: boolean }>;
    required: string[];
  };
}

export interface AdkAgentDefinition {
  id: string;
  name: string;
  role: string;
  description: string;
  systemInstruction: string;
  model: "LiteRT-LM (On-device)" | "Gemini Flash (Hybrid)";
  tools: AdkToolDefinition[];
  subAgents: string[];
}

export interface A2AMessage {
  id: string;
  timestamp: string;
  fromAgent: string;
  toAgent: string;
  taskType: "DELEGATE" | "QUERY_MEMORY" | "REPORT_RESULT" | "AUDIT_REQUEST";
  payload: Record<string, any>;
  status: "PENDING" | "EXECUTING" | "COMPLETED" | "FAILED";
  result?: any;
}

export const AP_TOOLS: AdkToolDefinition[] = [
  {
    name: "queryPersistentMemory",
    description: "Interoghează memoria persistentă SQLite / LocalVectorIndex a utilizatorului pe cele 15 tipuri de memorie.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termenul de căutare semantic sau cheia" },
        memoryType: { type: "string", description: "Tipul de memorie (personala, strategica, relationala, etc.)" },
      },
      required: ["query"],
    },
  },
  {
    name: "readApsStandard",
    description: "Citește cerințele normative din AccessPower Standard (APS) v1.0.0 pentru audit web sau fizic.",
    parameters: {
      type: "object",
      properties: {
        chapter: { type: "number", description: "Numărul capitolului (1..12)" },
        level: { type: "string", description: "Nivelul normativ (MUST, MUST_NOT, SHOULD)" },
      },
      required: [],
    },
  },
  {
    name: "searchLargeTaxpayers",
    description: "Caută în lista celor 1.423 de Mari Contribuabili ANAF actualizată oficial la 1 iulie 2024.",
    parameters: {
      type: "object",
      properties: {
        queryOrCui: { type: "string", description: "CUI-ul sau denumirea companiei" },
        county: { type: "string", description: "Județul sediului fiscal" },
      },
      required: ["queryOrCui"],
    },
  },
  {
    name: "auditAtfAccessibility",
    description: "Rulează verificarea Google Accessibility Test Framework (ATF) și contrast Material Color Utilities pe o interfață.",
    parameters: {
      type: "object",
      properties: {
        htmlOrUrl: { type: "string", description: "Fragmentul de cod HTML sau adresa web" },
      },
      required: ["htmlOrUrl"],
    },
  },
  {
    name: "executePhoneAction",
    description: "Comandă sistemul Android al telefonului Samsung Galaxy A34 (apel, calendar, alarmă, WhatsApp, SMS).",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", description: "CALL, WHATSAPP, ALARM, CALENDAR, REMINDER" },
        target: { type: "string", description: "Destinatarul sau titlul acțiunii" },
        details: { type: "string", description: "Informații suplimentare sau ora" },
      },
      required: ["action", "target"],
    },
  },
];

export const AP_SUB_AGENTS: AdkAgentDefinition[] = [
  {
    id: "ap-agent",
    name: "AP Agent",
    role: "Director Operațional Personal",
    description: "Agentul principal de coordonare, asistent vocal și decizional pentru utilizator.",
    systemInstruction:
      "Ești AP Agent, directorul operațional personal pentru Samsung Galaxy A34. Gestionezi sarcinile zilnice, memoria persistentă, vocea și delegarea către agenții specializați.",
    model: "LiteRT-LM (On-device)",
    tools: AP_TOOLS,
    subAgents: ["ap-hunter", "ap-agency", "ap-events", "ap-studio"],
  },
  {
    id: "ap-hunter",
    name: "AP Hunter",
    role: "Analiză Financiară & Prospectare",
    description: "Analizează companiile din Top 2026, bilanțurile ANAF 2025 și eligibilitatea UPA (Legea 448/2006).",
    systemInstruction:
      "Ești AP Hunter. Analizezi date financiare oficiale (CUI, cifră de afaceri, număr angajați) și calculezi obligațiile pentru fondul de handicap conform art. 78 din Legea 448/2006.",
    model: "LiteRT-LM (On-device)",
    tools: [AP_TOOLS[2]!, AP_TOOLS[0]!],
    subAgents: [],
  },
  {
    id: "ap-agency",
    name: "AP Agency",
    role: "Conformitate & Audit Accesibilitate",
    description: "Verifică conformitatea standardului AccessPower (APS) și Google ATF.",
    systemInstruction:
      "Ești AP Agency. Auditezi soluții digitale și spații fizice pentru conformitate cu normele europene EN 301 549 și standardul APS.",
    model: "LiteRT-LM (On-device)",
    tools: [AP_TOOLS[1]!, AP_TOOLS[3]!],
    subAgents: [],
  },
  {
    id: "ap-events",
    name: "AP Events",
    role: "Organizare Evenimente & Logictică",
    description: "Planifică conferințe, evenimente accesibile și comunicare logistică.",
    systemInstruction:
      "Ești AP Events. Gestionezi calendarul, invitațiile, locațiile accesibile și comunicarea cu participanții.",
    model: "LiteRT-LM (On-device)",
    tools: [AP_TOOLS[0]!, AP_TOOLS[4]!],
    subAgents: [],
  },
  {
    id: "ap-studio",
    name: "AP Studio",
    role: "Creație & Media Accesibilă",
    description: "Produce conținut media accesibil, descrieri audio, subtitrări și grafică conformă WCAG.",
    systemInstruction:
      "Ești AP Studio. Creezi materiale promoționale și educative complet accesibile conform nivelului AAA din APS.",
    model: "LiteRT-LM (On-device)",
    tools: [AP_TOOLS[1]!, AP_TOOLS[3]!],
    subAgents: [],
  },
];

/**
 * Generates ready-to-compile Kotlin source code for the Android app on Samsung Galaxy A34.
 */
export function generateAdkKotlinSource(): string {
  return `/**
 * Access Power (AP) Agent — Google ADK Kotlin v2.0.0 Implementation.
 * Package: ro.accesspower.agent.adk
 * Target: Samsung Galaxy A34 5G (Android 14 / One UI 6)
 *
 * Generated automatically from AP Agent Core.
 */

package ro.accesspower.agent.adk

import com.google.adk.kt.agents.LlmAgent
import com.google.adk.kt.models.litertlm.LiteRtLmModel
import com.google.adk.kt.runners.InMemoryRunner
import com.google.adk.kt.tools.FunctionTool
import com.google.adk.kt.tools.Tool
import com.google.adk.kt.sessions.SessionService
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collect

class APAgentAdkService(
    private val modelPath: String = "/data/local/tmp/gemma-2b-it-cpu-int4.bin"
) {
    // 1. On-device LiteRT-LM Model
    private val localModel = LiteRtLmModel(
        modelPath = modelPath,
        maxTokens = 1024,
        temperature = 0.4f
    )

    // 2. Tools
    @Tool
    fun queryPersistentMemory(query: String, memoryType: String?): String {
        return APAgentNativeBridge.querySqliteMemory(query, memoryType)
    }

    @Tool
    fun searchLargeTaxpayers(cuiOrName: String): String {
        return APAgentNativeBridge.queryLargeTaxpayers(cuiOrName)
    }

    @Tool
    fun executePhoneAction(action: String, target: String, details: String?): String {
        return APAgentNativeBridge.dispatchAndroidIntent(action, target, details ?: "")
    }

    // 3. Sub-agents
    val apHunter = LlmAgent(
        name = "AP Hunter",
        model = localModel,
        instruction = "Ești AP Hunter. Analizezi companiile din Top 2026 și calculezi fondul pentru Legea 448/2006."
    )

    val apAgency = LlmAgent(
        name = "AP Agency",
        model = localModel,
        instruction = "Ești AP Agency. Auditezi conformitatea AccessPower Standard și Google ATF."
    )

    // 4. Primary Root Agent
    val rootAgent = LlmAgent(
        name = "AP Agent",
        model = localModel,
        instruction = "Ești AP Agent, director operațional personal pe Samsung Galaxy A34.",
        subAgents = listOf(apHunter, apAgency)
    )

    private val runner = InMemoryRunner()

    suspend fun processUserPrompt(prompt: String, onChunk: (String) -> Unit): String {
        val fullResponse = StringBuilder()
        runner.runAsync(rootAgent, prompt).collect { event ->
            event.content?.let { chunk ->
                fullResponse.append(chunk)
                onChunk(chunk)
            }
        }
        return fullResponse.toString()
    }
}
`;
}
