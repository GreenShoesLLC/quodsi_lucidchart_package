// tests/model/tripwires.storage.test.ts
//
// Tripwires in Lucid (monorepo design _docs/engine_parity/designs/2026-12-15-tripwires-design.md,
// step 6): the page stores the `tripwires` list under `q_tripwires`, the page builder loads it
// into ModelDefinition.tripwires, the model-root projection carries it to the panels, and the
// document sent to a run has it. A State's limits and a capacity that follows a State are
// carried the same way.

import { StorageAdapter } from '../../src/core/StorageAdapter';
import { ModelDefinitionPageBuilder } from '../../src/core/ModelDefinitionPageBuilder';
import { LucidElementFactory } from '../../src/services/LucidElementFactory';
import { LucidVersionUpgrader } from '../../src/versioning/LucidVersionUpgrader';
import { projectModelRoot } from '../../src/core/modelRootProjection';
import { summarizeState } from '../../src/core/referenceSummaries';
import { ACTIVITY_CLEARABLE_KEYS } from '../../src/types/ActivityLucid';
import {
    ModelDefinition, Model, SimulationTimeType, PeriodUnit, State, modelDefinitionToCleanDocument,
} from '@quodsi/lucid-shared';
import { makeFakePage } from '../helpers/fakeProxies';

const OPEN = {
    id: 'open', name: 'Open a lane', watch: { kind: 'line', activityId: 'checkout' },
    per: { kind: 'state', stateId: 'lanes' }, when: { comparison: 'above', threshold: 3 },
    actions: [{ type: 'change_state', id: 'action-1', stateId: 'lanes', operation: 'add', value: 1 }],
};
const CLOSE = {
    id: 'close', name: 'Close a lane', enabled: false, watch: { kind: 'state', stateId: 'lanes' },
    when: { comparison: 'below', threshold: { stateId: 'floor' } }, reset: { level: 2 },
    actions: [{ type: 'fire', eventId: 'ev-bell' }],
};

function makeBuilder(): { builder: ModelDefinitionPageBuilder; storageAdapter: StorageAdapter } {
    const storageAdapter = new StorageAdapter();
    const builder = new ModelDefinitionPageBuilder(storageAdapter, new LucidElementFactory(storageAdapter));
    return { builder, storageAdapter };
}

function makeModelDefinition(): ModelDefinition {
    return new ModelDefinition(new Model('doc-1', 'M', 1, 12345, PeriodUnit.MINUTES, SimulationTimeType.Clock));
}

describe('StorageAdapter tripwires', () => {
    it('round-trips a stored list under q_tripwires, in the document shape', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setTripwires(page, [OPEN, CLOSE]);
        expect(adapter.getTripwires(page)).toEqual([OPEN, CLOSE]);
    });

    it('keeps only the document keys, so the engine parser never meets a stray one', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setTripwires(page, [{ ...OPEN, type: 'None', draft: true }]);
        expect(adapter.getTripwires(page)).toEqual([OPEN]);
    });

    it('stores nothing for an empty list, reads corrupt data as none, and clears', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setTripwires(page, [OPEN]);
        adapter.setTripwires(page, []);
        expect(page.shapeData.get('q_tripwires')).toBeUndefined();
        page.shapeData.set('q_tripwires', '{not json');
        expect(adapter.getTripwires(page)).toEqual([]);
        adapter.setTripwires(page, [OPEN]);
        adapter.clearTripwires(page);
        expect(page.shapeData.get('q_tripwires')).toBeUndefined();
    });

    it('snapshots and restores the list with the page model', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setTripwires(page, [OPEN]);
        const snapshot = adapter.snapshotPageModel(page);
        adapter.setTripwires(page, [CLOSE]);
        adapter.restorePageModel(page, snapshot);
        expect(adapter.getTripwires(page)).toEqual([OPEN]);
    });
});

describe('Tripwires reach the model, the panels and the run', () => {
    function loaded(): ModelDefinition {
        const { builder, storageAdapter } = makeBuilder();
        const page = makeFakePage('page-1');
        storageAdapter.setTripwires(page, [OPEN, CLOSE]);
        page.shapeData.set('q_tripwires', JSON.stringify([{ name: 'No id' }, OPEN, CLOSE]));
        const modelDefinition = makeModelDefinition();
        (builder as any).loadTripwires(page, modelDefinition);
        return modelDefinition;
    }

    it('loads each stored Tripwire, skipping one with no id', () => {
        expect(loaded().tripwires.getAll().map(t => t.id)).toEqual(['open', 'close']);
    });

    it('the model-root projection and the clean document carry them as stored', () => {
        expect(projectModelRoot(loaded()).tripwires).toEqual([OPEN, CLOSE]);
        expect(projectModelRoot(null).tripwires).toEqual([]);
        const document = modelDefinitionToCleanDocument(loaded()) as unknown as Record<string, unknown>;
        expect(document.tripwires).toEqual([OPEN, CLOSE]);
        const bare = modelDefinitionToCleanDocument(makeModelDefinition()) as unknown as Record<string, unknown>;
        expect('tripwires' in bare).toBe(false);
    });
});

describe('State limits and a capacity that follows a State', () => {
    it('the States summary carries a number State\'s limits', () => {
        const lanes = State.fromJSON({ id: 'lanes', name: 'Lanes', componentType: 'model', dataType: 'number',
            initialValue: 1, minValue: 1, maxValue: 6 });
        expect(summarizeState(lanes)).toMatchObject({ minValue: 1, maxValue: 6 });
    });

    it('a stored resource record keeps its capacity State through load and projection', () => {
        const { builder, storageAdapter } = makeBuilder();
        const page = makeFakePage('page-1');
        storageAdapter.setResources(page, [{ id: 'r1', name: 'Cashier', capacity: 1, capacityStateId: 'lanes' }]);
        const modelDefinition = makeModelDefinition();
        (builder as any).loadResources(page, modelDefinition);
        expect(modelDefinition.resources.getAll()[0].capacityStateId).toBe('lanes');
        expect(projectModelRoot(modelDefinition).resources?.[0].capacityStateId).toBe('lanes');
    });

    it('an activity can clear its capacity State', () => {
        expect(ACTIVITY_CLEARABLE_KEYS).toContain('capacityStateId');
    });
});

describe('ModelManager.updateModelRoot tripwires', () => {
    const PAGE = { id: 'page-1', shapeData: { get: () => undefined } } as any;

    it('persists a tripwires patch whole, an empty one too', async () => {
        const { ModelManager } = require('../../src/core/ModelManager');
        const saved: unknown[] = [];
        const mm: any = Object.create(ModelManager.prototype);
        mm.storageAdapter = { setTripwires: (_p: unknown, v: unknown) => { saved.push(v); }, getStorageFormat: () => null };
        mm.debug = { debug: () => {}, error: () => {}, warn: () => {} };
        mm.changeTracker = {
            modelDefinitionDirty: false, validationDirty: false, lastModelDefinitionUpdate: 0,
            lastValidationUpdate: 0, pendingChanges: new Set<string>(),
        };
        await mm.updateModelRoot({ tripwires: [OPEN] }, PAGE);
        await mm.updateModelRoot({ tripwires: [] }, PAGE);
        expect(saved).toEqual([[OPEN], []]);
        expect(mm.changeTracker.modelDefinitionDirty).toBe(true);
    });
});

describe('LucidVersionUpgrader tripwires', () => {
    function makeUpgradePage(id: string): any {
        const page = makeFakePage(id) as any;
        page.blocks = new Map();
        page.lines = new Map();
        page.getTitle = () => 'Test Page';
        page.shapeData.set('q_data', JSON.stringify({
            type: 'Model', id, version: '2026.10.11', name: 'M', reps: 1, oneClockUnit: 'MINUTES',
            simulationTimeType: 'Clock', runClockPeriod: 24, runClockPeriodUnit: 'HOURS',
        }));
        return page;
    }

    it('rolls a stored list back on upgrade failure, and removes one that did not exist', async () => {
        const page = makeUpgradePage('page-1');
        const originalRaw = JSON.stringify([OPEN]);
        page.shapeData.set('q_tripwires', originalRaw);
        const upgrader = new LucidVersionUpgrader('2027.08.01');
        await (upgrader as any).beginUpgrade(page);
        page.shapeData.set('q_tripwires', JSON.stringify([CLOSE]));
        await (upgrader as any).rollbackUpgrade(page);
        expect(page.shapeData.get('q_tripwires')).toBe(originalRaw);

        const fresh = makeUpgradePage('page-2');
        const second = new LucidVersionUpgrader('2027.08.01');
        await (second as any).beginUpgrade(fresh);
        fresh.shapeData.set('q_tripwires', JSON.stringify([CLOSE]));
        await (second as any).rollbackUpgrade(fresh);
        expect(fresh.shapeData.get('q_tripwires')).toBeUndefined();
    });
});
