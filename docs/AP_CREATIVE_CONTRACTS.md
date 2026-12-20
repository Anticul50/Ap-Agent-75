# AP CREATIVE CONTRACTS — Specificații Tipizate & Versionate (`APS-CRE-v2.0`)

Toate contractele sunt definite și validate în `src/sdk/creative-intelligence.ts`:

1. **`CreativeIntentContract`** — `contract_id`, `version`, `owner_id`, `project_id`, `objective`, `autonomy_level` (`L0`–`L5`), `constraints[]`, `authorized_sources[]`, `permitted_actions[]`, `deliverables[]`, `limits`, `integrity_hash`, `created_at`, `expires_at`.
2. **`CreativeConstraint`** — `id`, `kind` (`budget` | `time` | `accessibility` | `license` | `security` | `domain`), `rule`, `mandatory`.
3. **`CreativeContext`** — `context_id`, `project_id`, `sensitivity` (`public` | `intern` | `confidential` | `critic`), `domain`, `audience`, `available_channels[]`, `isolated_from_projects[]`, `device_profile`.
4. **`CreativeReference`** — `ref_id`, `title`, `domain`, `license`, `provenance`, `is_untrusted_external`, `injection_flagged`, `relevance_score`.
5. **`CreativeIdea`** — `idea_id`, `version`, `strategy`, `domain`, `title`, `summary`, `epistemic_status`, `provenance[]`, `invalidation_conditions[]`.
6. **`CreativeAlternative`** — `alternative_id`, `idea_id`, `direction_label`, `novelty_distance`, `alignment_score`.
7. **`CreativeCombination`** — `combination_id`, `source_idea_ids`, `emergent_principle`, `cross_domain_bridge`, `epistemic_status`.
8. **`CreativeConcept`** — `concept_id`, `version`, `objective`, `title`, `description`, `domain`, `kind`, `epistemic_status`, `maturity`, `accessibility_features[]`, `dependencies[]`, `license_required`, `provenance[]`, `invalidation_conditions[]`.
9. **`CreativePrototype`** — `prototype_id`, `version`, `concept_id`, `spec_markdown`, `sandbox_isolated: true`, `production_untouched: true`, `code_hygiene_passed`, `epistemic_status: "PROTOTYPE"`, `created_at`.
10. **`CreativeExperiment`** — `experiment_id`, `version`, `prototype_id`, `hypothesis`, `verification_criteria[]`, `sandbox_isolated: true`, `executed`, `passed`, `metrics`, `epistemic_status`.
11. **`CreativeEvaluation`** — `evaluation_id`, `target_id`, `originality`, `relevance`, `utility`, `feasibility_score`, `cost_eur`, `risk_score`, `impact_score`, `total_score`, `diversity_passed`, `originality_warning?`.
12. **`CreativeValidation`** — `validation_id`, `target_id`, `feasibility`, `ip_license_ok`, `ip_issues[]`, `diversity_ok`, `hallucination_guarded`, `independent_checks_passed`, `blocking_reasons[]`, `warnings[]`.
13. **`CreativeAuthorization`** — `authorization_id`, `contract_id`, `requested_level`, `action_description`, `approved_by_human`, `approved_at?`, `revocable: true`.
14. **`CreativeMemoryRecord`** — `record_id`, `version`, `project_id`, `partition` (9 partiții stricte), `epistemic_status`, `title`, `content`, `sensitivity`, `provenance[]`, `created_at`, `updated_at`.
15. **`CreativeFeedback`** — `feedback_id`, `outcome_id`, `rating`, `note`, `created_at`.
16. **`CreativeProvenance`** — `source_id`, `origin_type`, `origin_label`, `license`, `created_at`, `content_hash`.
17. **`CreativeAuditEvent`** — `event_id`, `outcome_id`, `stage`, `from_state`, `to_state`, `actor`, `decision`, `note`, `at` (redactat cu `redactSecretsInLog`).
18. **`CreativeOutcome`** — contract compozit de ieșire cu `standard: "APS-CRE-v2.0"`, `state`, `stages_completed[]`, `acceptance`, `checkpoints[]`, `resources_consumed`, serializabil JSON-LD (`https://schema.org/CreativeWork`).
