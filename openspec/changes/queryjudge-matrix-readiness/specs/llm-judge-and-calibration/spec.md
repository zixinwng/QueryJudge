# Spec Delta

## ADDED Requirements

### Requirement: Prompt injection of symptom-tag vocabulary
When a project enables symptom tags, the system SHALL render the project's configured tag keys, labels, and optional descriptions into the annotation prompt and SHALL instruct the model to return an optional `symptom_tags` array alongside the existing grade, reason, and confidence fields.

#### Scenario: Prompt contains only configured keys
- **WHEN** a project configures `category_mismatch` and `price_mismatch`
- **THEN** the rendered prompt lists exactly those keys and does not mention other presets

#### Scenario: Disabled taxonomy leaves the prompt unchanged
- **WHEN** a project has symptom tags disabled
- **THEN** the annotation prompt contains no tag vocabulary and the output contract remains grade, reason, and confidence

### Requirement: Structured tag output validation
The system SHALL parse `symptom_tags` from LLM responses as a string array, silently drop keys not present in the project vocabulary or the wrong type, keep the remaining valid keys on the judgment, and record dropped values in `audit_logs`.

#### Scenario: Unknown keys are dropped
- **WHEN** an LLM returns `["category_mismatch", "made_up_key"]`
- **THEN** the judgment stores only `category_mismatch` and an audit entry records the dropped key

#### Scenario: Malformed tag output does not fail annotation
- **WHEN** an LLM returns `symptom_tags` as a string or an object instead of an array
- **THEN** the judgment is still recorded with an empty tag list and the parse anomaly is audited

#### Scenario: Legacy responses remain valid
- **WHEN** an LLM response omits `symptom_tags`, as older prompt versions did
- **THEN** the judgment is recorded normally with no tags and no error

### Requirement: Calibration-passed LLM eligibility
The system SHALL treat an LLM configuration as calibration-passed when its latest completed calibration run has a non-null weighted kappa at or above the project's `qcConfig.kappaThreshold` (default `0.6`) and the run's prompt version matches the configuration's current prompt version. This predicate SHALL gate `fast_llm` regression gates.

#### Scenario: Passing cascade config is eligible
- **WHEN** the latest completed calibration run for an `llm_cascade` config reports `kappa >= 0.6` for the current prompt version
- **THEN** the config is eligible to score incremental gate pairs

#### Scenario: Stale or failing calibration is ineligible
- **WHEN** the latest run predates the current prompt version or reports `kappa < 0.6`
- **THEN** the config is not eligible and `fast_llm` gate creation fails with `llm_calibration_required`

#### Scenario: Panel fallback
- **WHEN** no cascade config is calibration-passed but a panel configuration is
- **THEN** the gate uses the calibration-passed panel configuration

### Requirement: Standalone calibration and tagging
Symptom-tag prompt injection, tag parsing, and calibration eligibility MUST operate without any sister-system link or external service beyond the project's own LLM provider.

#### Scenario: Project with no webhook or sister link tags LLM output
- **WHEN** a standalone project runs LLM pre-annotation with symptom tags enabled and no webhook configured
- **THEN** tags are injected, parsed, validated, and stored normally with no outbound call other than the LLM provider
