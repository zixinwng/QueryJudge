# Spec Delta

## ADDED Requirements

### Requirement: Project symptom-tag configuration
The system SHALL store `projects.symptom_tags_config` as `{ enabled: boolean, require_below_grade: number | null, tags: Array<{ key, label, description? }> }` and expose it on project read, update, and create APIs. Tag keys MUST be unique per project, non-empty, and restricted to lowercase snake case; `require_below_grade` MUST be `null` or a non-negative integer within the project's grading levels.

#### Scenario: Project manager saves a custom taxonomy
- **WHEN** a project manager PATCHes `symptom_tags_config` with `enabled: true`, `require_below_grade: 2`, and two uniquely keyed tags
- **THEN** the API persists the JSON configuration and a subsequent `GET /v1/projects/:id` returns it unchanged

#### Scenario: Duplicate or malformed tags are rejected
- **WHEN** the submitted tag list contains a duplicate key, an empty key, or a non-snake-case key
- **THEN** the API returns `400 invalid_request` without persisting any part of the configuration

#### Scenario: Disabled taxonomy preserves historical data
- **WHEN** a project disables symptom tags after judgments already carry tags
- **THEN** existing `judgments.symptom_tags_json` and `gold_labels.symptom_tags_json` values remain readable while new tag capture is no longer required

#### Scenario: Projects without configuration remain valid
- **WHEN** a project has never configured symptom tags
- **THEN** reads return an empty/disabled default configuration and all existing project APIs behave as before

### Requirement: Preset symptom-tag templates
The system SHALL offer an e-commerce preset (`category_mismatch`, `brand_model_mismatch`, `attribute_mismatch`, `intent_mismatch`, `price_mismatch`, `low_quality_or_policy`) and a content/knowledge preset (`off_topic`, `outdated`, `shallow_content`, `duplicate_spam`, `policy_violation`) that prefill the configuration form without being auto-applied to a project.

#### Scenario: Manager applies the e-commerce preset
- **WHEN** a project manager selects the e-commerce template in project settings
- **THEN** the form is populated with the six documented keys and their labels, and nothing is persisted until the manager saves

### Requirement: Project settings console
The Web UI SHALL expose an editable project settings view at `/settings/projects/:id` covering `gradingConfig.levels`, `fingerprintFields`, `qcConfig` (kappa threshold, golden sampling rate, resample rate), `dispatchConfig`, and `symptomTagsConfig`, and SHALL surface server validation errors without losing unsaved input.

#### Scenario: PM updates grading and QC configuration
- **WHEN** a project manager edits grading levels and the QC kappa threshold and saves
- **THEN** the page persists both values through the project PATCH endpoint and reloads the normalized configuration

#### Scenario: Invalid configuration is rejected visibly
- **WHEN** the server rejects a configuration update with `400`
- **THEN** the form remains populated and displays a field-level error instead of silently discarding the edit

### Requirement: Standalone project configuration
Project configuration, including symptom tags, MUST NOT require any sister-system link, token, or environment variable.

#### Scenario: Fresh standalone project configures tags
- **WHEN** a tenant with no other SearchLab product creates a project and configures symptom tags
- **THEN** the configuration is saved and usable for annotation, LLM prompts, and exports without any external dependency
