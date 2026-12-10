// quodsim-react/src/features/editors/__tests__/modelEditorSeam.tsx
//
// Test seam for the Model editor (spec 2026-09-12; shared editor 2026-09-13):
// the REAL production chain -- the extension's own projectModelRoot ->
// createModelRootSource -> createLucidModelStateAccessor -- with only the
// postMessage transport faked, rendered through LucidModelEditor exactly as
// ModelEditorForPage renders it. projectModelRoot only calls .getAll() on a
// definition's lists and .toJSON() on four of them, so `definition()` builds a
// duck-typed ModelDefinition and the real mapping runs.
//
// Not a test file (no ".test." in the name), so Vitest does not collect it.
// Test files that mount the editor must mock MessageProvider themselves.

import React from 'react'
import { render } from '@testing-library/react'
import { PeriodUnit, SimulationTimeType } from '@quodsi/lucid-shared'
import type { ModelDefinition, ModelRootProjection } from '@quodsi/lucid-shared'
import { projectModelRoot } from '../../../../../src/core/modelRootProjection'
import { createModelRootSource, type ModelRootTransport } from '../../../adapters/useModelRootSource'
import { createLucidModelStateAccessor } from '../../../adapters/LucidModelStateAccessor'
import { LucidModelEditor, type LucidModelEditorProps } from '../LucidModelEditor'

type ListKey =
  | 'generators' | 'arrivalPatterns' | 'arrivalSchedules' | 'workSchedules' | 'activities'
  | 'connectors' | 'entities' | 'states' | 'resources' | 'resourceRequirements' | 'events'

const LIST_KEYS: ListKey[] = [
  'generators', 'arrivalPatterns', 'arrivalSchedules', 'workSchedules', 'activities',
  'connectors', 'entities', 'states', 'resources', 'resourceRequirements', 'events',
]

/** Lists whose rows projectModelRoot serializes with .toJSON(). */
const TO_JSON_KEYS = new Set<ListKey>(['arrivalPatterns', 'arrivalSchedules', 'workSchedules', 'resourceRequirements', 'events'])

export type DefinitionParts = Partial<Record<ListKey, Array<Record<string, unknown>>>> & {
  model?: Record<string, unknown>
}

/**
 * A duck-typed ModelDefinition. The model's fields default to values that trip
 * no complexity-view tell (10 replications, minutes, clock, no warmup).
 */
export function definition(parts: DefinitionParts = {}): ModelDefinition {
  const def: Record<string, unknown> = {
    model: {
      id: 'model-1',
      name: 'My Model',
      description: '',
      replications: 10,
      seed: 12345,
      timeUnit: PeriodUnit.MINUTES,
      timeMode: SimulationTimeType.Clock,
      warmupTime: { value: 0, unit: PeriodUnit.HOURS },
      runTime: { value: 24, unit: PeriodUnit.HOURS },
      warmupDateTime: null,
      startDateTime: null,
      finishDateTime: null,
      levers: [],
      ...parts.model,
    },
  }
  for (const key of LIST_KEYS) {
    const rows = parts[key] ?? []
    def[key] = {
      getAll: () => (TO_JSON_KEYS.has(key) ? rows.map((row) => ({ ...row, toJSON: () => row })) : rows),
    }
  }
  return def as unknown as ModelDefinition
}

type FakeTransport = ModelRootTransport & {
  send: ReturnType<typeof vi.fn>
  saveShape: ReturnType<typeof vi.fn>
}

/** The real source + accessor, fed projectModelRoot(def) as a MODEL_ROOT_SNAPSHOT would feed it. */
export function modelRootSeam(def: ModelDefinition, transportOverrides: Partial<ModelRootTransport> = {}, pageId = 'page-1') {
  const transport = {
    send: vi.fn().mockResolvedValue(undefined),
    saveShape: vi.fn().mockResolvedValue(undefined),
    ...transportOverrides,
  } as FakeTransport
  const source = createModelRootSource(transport)
  source.acceptSnapshot({ ...projectModelRoot(def), pageId })
  const accessor = createLucidModelStateAccessor(source.deps)

  /**
   * Accept a host snapshot: the CURRENT projection (echo included) with
   * `modelChanges` applied flat and under `model`, and `rootChanges` applied
   * at the root. Call inside act().
   */
  const pushSnapshot = (
    modelChanges: Record<string, unknown> = {},
    rootChanges: Record<string, unknown> = {},
    envelopeId?: string,
  ) => {
    const current = source.deps.getModelDefinition() as Record<string, unknown>
    source.acceptSnapshot(
      {
        ...current,
        ...rootChanges,
        ...modelChanges,
        model: { ...(current.model as Record<string, unknown>), ...modelChanges },
      } as unknown as ModelRootProjection,
      envelopeId,
    )
  }

  return { transport, source, accessor, pushSnapshot }
}

type EditorOptions = {
  transport?: Partial<ModelRootTransport>
  props?: Partial<Omit<LucidModelEditorProps, 'accessor'>>
}

/** Render the Lucid host of the shared ModelEditor over the seam, as ModelEditorForPage does. */
export function mountModelEditor(def: ModelDefinition = definition(), options: EditorOptions = {}) {
  const seam = modelRootSeam(def, options.transport)
  return { ...seam, ...render(<LucidModelEditor accessor={seam.accessor} {...options.props} />) }
}
