// @quodsi/lucid-shared -- the Lucid-only layer shared by the editor extension
// and its panel. Local modules are exported whole; names from @quodsi/shared
// are re-exported by name, HERE and nowhere else in this package (no shim
// files), and only those the extension or panel actually import from here
// (trimmed 2026-09-17). A consumer may also import from @quodsi/shared
// directly -- add a re-export below only when a Lucid consumer needs it.
// Never `export *` from @quodsi/shared: its names collide with ours.

// ---------------------------------------------------------------------------
// Local modules
// ---------------------------------------------------------------------------


export * from './types/common';
export * from './types/EditorReferenceData';
export * from './types/ModelItemData';
export * from './types/ModelRootProjection';
export * from './types/devtools/DevToolsTypes';
export {
  SwimLaneResourceData,
  SwimLaneLaneMapping,
  SwimLaneQuodsiData,
  SwimLaneContainment,
} from './types/swimlane/SwimLaneQuodsiData';

export * from './quodsi-messaging';
export { LUCID_CLIENT_OUTDATED_MESSAGE } from './clientOutdated';

// ---------------------------------------------------------------------------
// Re-exports from @quodsi/shared
// ---------------------------------------------------------------------------

// Versions and logging
export { MODEL_SCHEMA_VERSION, ENGINE_VERSION } from '@quodsi/shared';
export { configureLogger, getLogger, consoleSink, installDebugGlobal, resetLoggerForTests } from '@quodsi/shared';
export type { LogLevel } from '@quodsi/shared';
export { QUODSI_ICON_BASE64 } from '@quodsi/shared';
export type { ResourceFinancialPropertiesJson } from '@quodsi/shared';

// Paste rules (pure; PasteNormalizer applies them to Lucid's records)
export { pasteActivity, pasteGenerator, pasteConnector } from '@quodsi/shared';
export type { NamedRecord } from '@quodsi/shared';

// Platform (the version manager registers its upgrader for PlatformType.Lucid)
export { PlatformType } from '@quodsi/shared';

// Modal window size preference (the extension sizes modals from it)
export { DEFAULT_MODAL_SIZE, MODAL_SIZE_DIMENSIONS } from '@quodsi/shared';
export type { ModalSize } from '@quodsi/shared';

// Expression builder: what the state-change dialog hands the builder modal
export type { ExpressionBuilderRequest } from '@quodsi/shared';

// Validation: the gate, its copy, and the result types messages carry
export { ValidationMessages, evaluateValidationGate, ValidationSeverity } from '@quodsi/shared';
export type { ValidationIssue, ValidationResult } from '@quodsi/shared';

// Entitlements
export type { EntitlementPlanSource } from '@quodsi/shared';

// Domain model
export {
  Activity,
  ActivityFinancialProperties,
  ActivityListManager,
  ArrivalPattern,
  ArrivalSchedule,
  ComponentType,
  ConnectType,
  Connector,
  Duration,
  Entity,
  FailureProperties,
  Generator,
  GeneratorType,
  ModelDefaults,
  ModelDefinition,
  PeriodUnit,
  RequirementClause,
  RequirementMode,
  Resource,
  ResourceFinancialProperties,
  ResourceRequest,
  ResourceRequirement,
  SeasonMode,
  SimulationObject,
  SimulationObjectType,
  SimulationTimeType,
  State,
  StateCondition,
  StateModification,
  StateType,
  UnitlessSample,
  WorkSchedule,
  ModelEvent,
  Tripwire,
  ConstantDistribution,
  createAssignModification,
  generateUUID,
} from '@quodsi/shared';
// The core's DOMAIN Model/Scenario; its plain Model/Scenario are the thin
// SaaS-side shapes.
export { DomainModel as Model, DomainScenario as Scenario } from '@quodsi/shared';
export type { QueueRanking } from '@quodsi/shared';

// Actions
export {
  ActionType,
  Action,
  createAssignAction,
  createSeizeAction,
  createReleaseAction,
  createDelayAction,
} from '@quodsi/shared';

// Case-insensitive SimulationObjectType parse (spec 2026-09-15 §1), used by
// the extension's element handlers and the panel's type detection.
export { parseSimulationObjectType } from '@quodsi/shared';

// Model field roster -- the model-root snapshot and the Model editor's
// settings patch are both built from it (spec 2026-09-12).
export { MODEL_FIELD_KEYS, MODEL_DATE_FIELD_KEYS } from '@quodsi/shared';

// Schema version order: the page-load upgrade skips a page stamped at or
// above this package's version, as drawio does.
export { compareVersions } from '@quodsi/shared';

// Plan names and plan-limit (402) wording, one table for every host.
export { formatPlanName, PLAN_FREE, entitlementLimitMessage } from '@quodsi/shared';

// Scenario levers. `ScenarioLever` is the two-shape union since SP3d (path
// shape + the old property shape, translated on read -- J1); Lucid stores and
// copies levers opaquely. `createScenarioLever` builds the OLD shape, for
// fixtures that model levers stored before SP3d.
export {
  createScenarioLever,
  ScenarioPropertyName,
} from '@quodsi/shared';
export type { ScenarioLever } from '@quodsi/shared';

// The path-shaped lever's `actions[<stepId>].<field>` splitter (final review
// I2): PasteNormalizer uses it to repoint a step lever's path through the
// same id map it already repoints the old-shape `actionId` through.
export { splitActionPath } from '@quodsi/shared';

// The clean wire document: Lucid serializes a live ModelDefinition with the
// same assembly step drawio, Visio and Studio use (defToCleanDocument), and
// types its stored page data with the same ISerialized* shapes.
export { modelDefinitionToCleanDocument } from '@quodsi/shared';
export type {
  ISerializedModel,
  ISerializedEntity,
  ISerializedState,
  ISerializedResourceRequirement,
  ISerializedArrivalPattern,
  ISerializedArrivalSchedule,
  ISerializedWorkSchedule,
  ISerializedModelEvent,
  ISerializedSeizeAction,
  ISerializedReleaseAction,
} from '@quodsi/shared';

// Shift layout coordinates into the page SVG's frame (the extension's pageSvg.ts).
export { offsetLayoutCoordinates } from '@quodsi/shared';

// The model catalog relayed to the compiled Studies/Advisor modals (STUDIO_CATALOG).
export { buildRelayedCatalog } from '@quodsi/shared';
export type { RelayedCatalog } from '@quodsi/shared';

// The Advisor's host lines (one copy, in @quodsi/shared's advisor/hostLines):
// the extension refuses a build or sync on the wrong page with these.
export { OTHER_PAGE_LINE, NOT_EMPTY_LINE } from '@quodsi/shared';

// Page conversion: topology rule, naming policy, structured-name parsing,
// unique names, per-pass name bookkeeping and the mapping preview -- the same
// rules drawio and Visio use; the extension adapts its SDK proxies to
// NameableShape. DiagramElementType is the Lucid name for DiagramElementKind
// (an alias, not a second enum: enums are nominal).
export { classifyByTopology, pickName, pickConnectorName, ConversionNamer, generateUniqueName } from '@quodsi/shared';
// The name a new model gets from its document title (generic -> timestamped).
export { resolveModelName } from '@quodsi/shared';
export { DiagramElementKind, DiagramElementKind as DiagramElementType } from '@quodsi/shared';
export type { NameableShape, ElementMappingPreview, ConversionPreviewData, MappingSource, ElementTypeInfo } from '@quodsi/shared';
export {
  parseStructuredName,
  extractActivityFields,
  extractGeneratorFields,
  extractResourceFields,
  extractSimulationType,
} from '@quodsi/shared';

// Resources (storage format 2): auto-resource planning, claim resolution,
// auto-requirement reconciliation, and the validation copy for refused
// claims, which ModelManager.validateModel() appends at build time.
export { planAutoResources, resolveResourceLinks, stripTransientResourceMarkers } from '@quodsi/shared';
export { reconcileAutoRequirements, isPlainAutoRequirement, resourceLinkIssues } from '@quodsi/shared';
export type { ActivityResourceRef, ResourceClaim, ResourceLaneRef, ResourceLinkRejection } from '@quodsi/shared';

// Delete rules (spec 2026-09-11): ModelManager runs the same pure rules over
// stored shape data that drawio, Visio and Studio run in the browser.
export {
  removeEntityReferences,
  pickFallbackEntityId,
  removeStateReferences,
  renameStateReferences,
  stateRenameSteps,
  findExpressionsReferencingState,
  removeRequirementReferences,
  removeResourceReferences,
} from '@quodsi/shared';
export type { StateReferenceScope, ReferenceCleanupOptions, SeizeReleaseDisposition } from '@quodsi/shared';

// Version upgrade: framework, pure engine and element-envelope helpers. The
// Lucid glue lives in the extension's src/versioning. isEnvelope is not
// re-exported: it would collide with the messaging one.
export {
  BaseVersionUpgrader,
  VersionManager,
  VersionUpgraderFactory,
  UpgradeIssueSeverity,
  upgradeElements,
  flattenEnvelope,
  makeEnvelope,
} from '@quodsi/shared';
export type { UpgradeOptions, VersionManagerOptions, UpgradeIssue, RawElement } from '@quodsi/shared';
