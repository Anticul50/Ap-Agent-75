# AP CREATIVE CAPABILITY MATRIX (`H16` — 35 Capabilități Obligatorii)

Legendă oficială: `EXISTING` | `REUSED` | `CONSOLIDATED` | `IMPLEMENTED` | `INTEGRATED` | `VERIFIED` | `PARTIAL` | `BLOCKED` | `NOT_IMPLEMENTED`.

| # | Capabilitate | Simbol real (`src/sdk/creative-intelligence.ts`) | Dependențe | Contract Intrare → Ieșire | Limită operațională | Statut | Verificare |
|---|---|---|---|---|---|---|---|
| 01 | Generative Intelligence | `generateDiverseIdeas` | `H01`, `H03` | `CreativeIntentContract` → `CreativeIdea[]` | max 10/ciclu | `IMPLEMENTED` | `VERIFIED` |
| 02 | Divergent Thinking | `generateDiverseIdeas` | `H12` | `CreativeContext` → `CreativeAlternative[]` | min 4 axe conceptuale | `IMPLEMENTED` | `VERIFIED` |
| 03 | Convergent Thinking | `evaluateDecisionAlternatives` | `cognitive-kernel` | `CreativeAlternative[]` → `CreativeEvaluation[]` | multicriterial determinist | `REUSED` / `INTEGRATED` | `VERIFIED` |
| 04 | Associative Intelligence | `discoverAssociativeLinks` | `knowledge-intelligence`, `memory-intelligence` | `CreativeContext` → `CreativeReference[]` | local cosine top-k | `INTEGRATED` | `VERIFIED` |
| 05 | Lateral Thinking | `generateDiverseIdeas` (`lateral`) | `H01`, `H12` | `CreativeConstraint[]` → `CreativeIdea` | nu încalcă politica | `IMPLEMENTED` | `VERIFIED` |
| 06 | Analogical Reasoning | `applyAnalogicalTransfer` | `cognitive-kernel` | `CreativeIdea` → `CreativeConcept` | verificare compatibilitate | `INTEGRATED` | `VERIFIED` |
| 07 | Conceptual Blending | `blendConcepts` | `H03`, `H06` | `CreativeIdea[]` → `CreativeCombination[]` | max 20 combinații | `IMPLEMENTED` | `VERIFIED` |
| 08 | First-Principles Thinking | `decomposeFirstPrinciples` | `H05` | `CreativeIntentContract` → `CreativeIdea` | axiome explicite | `IMPLEMENTED` | `VERIFIED` |
| 09 | Problem Reframing | `reframeProblemSafely` | `H01` | `CreativeIntentContract` → `CreativeAlternative` | păstrează obiectivul | `IMPLEMENTED` | `VERIFIED` |
| 10 | Counterfactual Creativity | `generateDiverseIdeas` (`counterfactual`) | `cognitive-kernel`, `strategy` | `CreativeContext` → `CreativeIdea` | etichetat `SIMULATION` | `INTEGRATED` | `VERIFIED` |
| 11 | Innovation Intelligence | `buildInnovationConcept` | `research-intelligence`, `H11` | `CreativeContext` → `CreativeConcept` | verificare fezabilitate | `INTEGRATED` | `VERIFIED` |
| 12 | Product Creation Intelligence | `buildPrototypeSpec` | `H05`, `H11` | `CreativeConcept` → `CreativePrototype` | max 5 prototipuri/ciclu | `IMPLEMENTED` | `VERIFIED` |
| 13 | Service Creation Intelligence | `buildPrototypeSpec` (`service`) | `H11`, `H22` | `CreativeConcept` → `CreativePrototype` | flux om–sistem inclus | `IMPLEMENTED` | `VERIFIED` |
| 14 | Business Model Creativity | `buildBusinessModelVariant` | `H03`, `strategy` | `CreativeConcept` → `CreativeConcept` | sustenabilitate & cost 0 EUR | `INTEGRATED` | `VERIFIED` |
| 15 | Technology Creativity | `evaluateFeasibility` (`tech`) | `H05`, `H11` | `CreativeConcept` → `CreativeValidation` | separă realul de ipotetic | `IMPLEMENTED` | `VERIFIED` |
| 16 | Architecture Creativity | `buildPrototypeSpec` (`architecture`) | `manifest`, `aps-standard` | `CreativeConcept` → `CreativePrototype` | respectă contractele | `INTEGRATED` | `VERIFIED` |
| 17 | System Design Intelligence | `buildPrototypeSpec` (`system`) | `cognitive-kernel` | `CreativeConcept` → `CreativePrototype` | modular și verificabil | `IMPLEMENTED` | `VERIFIED` |
| 18 | Process Creativity | `buildPrototypeSpec` (`process`) | `H11` | `CreativeConstraint[]` → `CreativePrototype` | elimină redundanțele | `IMPLEMENTED` | `VERIFIED` |
| 19 | Multimodal Creativity | `adaptMultimodalCreativeBrief` | `voice-nlp-engine`, `voice-adapters` | `CreativeConcept` → `MultimodalBrief` | canale efectiv disponibile | `INTEGRATED` | `VERIFIED` |
| 20 | Narrative Intelligence | `buildNarrativePitch` | `conversation-intelligence` | `CreativeConcept` → `CreativeOutcome` | adaptat auditoriului | `INTEGRATED` | `VERIFIED` |
| 21 | Design Intelligence | `buildPrototypeSpec` (`ui_ux`) | `ui-map`, `aps-standard` | `CreativeConcept` → `CreativePrototype` | criterii accesibilitate | `INTEGRATED` | `VERIFIED` |
| 22 | Accessibility Creativity | `applyAccessibilityByDesign` | `library.server`, `laws` | `CreativeConcept` → `CreativeConcept` | APS / WCAG din faza 0 | `INTEGRATED` | `VERIFIED` |
| 23 | Resource Recombination | `recombineLocalOpenResources` | `H07`, `H13`, `repository-knowledge.server` | `CreativeContext` → `CreativeIdea` | preferă OSS local 0 EUR | `IMPLEMENTED` / `INTEGRATED` | `VERIFIED` |
| 24 | Cross-Domain Innovation | `discoverAssociativeLinks` | `knowledge-intelligence` | `CreativeContext` → `CreativeCombination` | domenii distincte | `INTEGRATED` | `VERIFIED` |
| 25 | Concept Evolution | `evolveCreativeConcept` | `H17`, `H18` | `CreativeConcept` → `CreativeConcept(v+1)` | max 3 iterații/ciclu | `IMPLEMENTED` | `VERIFIED` |
| 26 | Rapid Prototyping Intelligence | `runIsolatedCreativeExperiment` | `H18`, `manifest` | `CreativePrototype` → `CreativeExperiment` | strict sandbox izolat | `IMPLEMENTED` | `VERIFIED` |
| 27 | Creative Evaluation | `runIndependentCreativeValidator` | `H08`, `H11` | `CreativeConcept` → `CreativeEvaluation` | scor explicabil 0–100 | `IMPLEMENTED` | `VERIFIED` |
| 28 | Creative Self-Criticism | `runIndependentCreativeValidator` | `H08`, `H05` | `CreativeConcept` → `CreativeValidation` | fără autorepetare | `IMPLEMENTED` | `VERIFIED` |
| 29 | Creative Memory | `saveCreativeMemoryRecord` | `H09`, `memory-intelligence` | `CreativeMemoryRecord` → `PartitionedCreativeStore` | 9 partiții separate | `INTEGRATED` | `VERIFIED` |
| 30 | Adaptive Creative Intelligence | `recordCreativeFeedback` | `H12` | `CreativeFeedback` → `AdaptiveWeights` | fără modificări autonome cod | `IMPLEMENTED` | `VERIFIED` |
| 31 | Opportunity Creation | `runControlledCreativeCycle` | `research-intelligence`, `strategy` | `CreativeContext` → `CreativeOutcome` | contract interoperabil | `INTEGRATED` | `VERIFIED` |
| 32 | Constraint-Driven Creativity | `generateDiverseIdeas` (`constraint_driven`) | `H03`, `H13` | `CreativeConstraint[]` → `CreativeIdea` | optimizare buget 0 EUR | `IMPLEMENTED` | `VERIFIED` |
| 33 | Experimental Intelligence | `runIsolatedCreativeExperiment` | `H08`, `H18` | `CreativeExperiment` → `CreativeExperiment` | max 5/ciclu izolate | `IMPLEMENTED` | `VERIFIED` |
| 34 | Emergent Concept Discovery | `blendConcepts` | `H06`, `H12` | `CreativeIdea[]` → `CreativeCombination[]` | punți semantic distanțate | `IMPLEMENTED` | `VERIFIED` |
| 35 | Continuous Creative Evolution | `runControlledCreativeCycle` | `H17`, `H19`, `H20` | `CreativeFeedback` → `CreativeOutcome` | nu alterează politici/cod | `IMPLEMENTED` | `VERIFIED` |
