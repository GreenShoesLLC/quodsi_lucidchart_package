// tests/model/events.storage.test.ts
//
// Named model events in Lucid (monorepo spec 2026-12-10 named-model-events
// part 2, step 7): the page stores the `events` list under `q_events`, the
// page builder loads it into ModelDefinition.events, the model-root
// projection carries it to the panels, and the document sent to a run has it.

import { StorageAdapter } from '../../src/core/StorageAdapter';
import { ModelDefinitionPageBuilder } from '../../src/core/ModelDefinitionPageBuilder';
import { LucidElementFactory } from '../../src/services/LucidElementFactory';
import { LucidVersionUpgrader } from '../../src/versioning/LucidVersionUpgrader';
import { projectModelRoot } from '../../src/core/modelRootProjection';
import {
    ModelDefinition, Model, SimulationTimeType, PeriodUnit, modelDefinitionToCleanDocument,
} from '@quodsi/lucid-shared';
import { makeFakePage } from '../helpers/fakeProxies';

const TRUCK = { id: 'ev-truck', name: 'Truck arrived', timer: { every: { unit: 'hours', value: 4 } } };
const VAN = {
    id: 'ev-van', name: 'Van arrived',
    timer: { every: { unit: 'hours', value: 2 }, firstAt: { unit: 'minutes', value: 30 } },
};
const BELL = { id: 'ev-bell', name: 'Bell' };

function makeBuilder(): { builder: ModelDefinitionPageBuilder; storageAdapter: StorageAdapter } {
    const storageAdapter = new StorageAdapter();
    const builder = new ModelDefinitionPageBuilder(storageAdapter, new LucidElementFactory(storageAdapter));
    return { builder, storageAdapter };
}

function makeModelDefinition(): ModelDefinition {
    return new ModelDefinition(new Model('doc-1', 'M', 1, 12345, PeriodUnit.MINUTES, SimulationTimeType.Clock));
}

describe('StorageAdapter events', () => {
    it('returns an empty array when nothing is stored', () => {
        expect(new StorageAdapter().getEvents(makeFakePage('page-1'))).toEqual([]);
    });

    it('round-trips a stored list under q_events', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setEvents(page, [TRUCK, VAN, BELL] as any);
        expect(adapter.getEvents(page)).toEqual([TRUCK, VAN, BELL]);
        expect(JSON.parse(page.shapeData.get('q_events') as string)).toEqual([TRUCK, VAN, BELL]);
    });

    it('strips the class `type` tag before storing', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setEvents(page, [{ ...BELL, type: 'None' }] as any);
        expect(JSON.parse(page.shapeData.get('q_events') as string)).toEqual([BELL]);
    });

    it('stores nothing for an empty list', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setEvents(page, [BELL] as any);
        adapter.setEvents(page, []);
        expect(page.shapeData.get('q_events')).toBeUndefined();
        expect(adapter.getEvents(page)).toEqual([]);
    });

    it('reads corrupt or non-list data as no events', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        page.shapeData.set('q_events', '{not json');
        expect(adapter.getEvents(page)).toEqual([]);
        page.shapeData.set('q_events', JSON.stringify({ id: 'x' }));
        expect(adapter.getEvents(page)).toEqual([]);
    });

    it('clears the list, alone and with the rest of the model', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setEvents(page, [BELL] as any);
        adapter.clearEvents(page);
        expect(page.shapeData.get('q_events')).toBeUndefined();
    });

    it('snapshots and restores the list with the page model', () => {
        const adapter = new StorageAdapter();
        const page = makeFakePage('page-1');
        adapter.setEvents(page, [TRUCK] as any);
        const snapshot = adapter.snapshotPageModel(page);
        adapter.setEvents(page, [BELL] as any);
        adapter.restorePageModel(page, snapshot);
        expect(adapter.getEvents(page)).toEqual([TRUCK]);

        const empty = makeFakePage('page-2');
        const before = adapter.snapshotPageModel(empty);
        adapter.setEvents(empty, [BELL] as any);
        adapter.restorePageModel(empty, before);
        expect(empty.shapeData.get('q_events')).toBeUndefined();
    });
});

describe('ModelDefinitionPageBuilder.loadEvents', () => {
    it('adds each stored event, with its timer, to the model definition', () => {
        const { builder, storageAdapter } = makeBuilder();
        const page = makeFakePage('page-1');
        storageAdapter.setEvents(page, [TRUCK, VAN, BELL] as any);
        const modelDefinition = makeModelDefinition();

        (builder as any).loadEvents(page, modelDefinition);

        expect(modelDefinition.events.getAll().map(e => e.toJSON())).toEqual([TRUCK, VAN, BELL]);
    });

    it('skips a record with no id and adds nothing for an empty page', () => {
        const { builder, storageAdapter } = makeBuilder();
        const page = makeFakePage('page-1');
        const modelDefinition = makeModelDefinition();
        (builder as any).loadEvents(page, modelDefinition);
        expect(modelDefinition.events.getAll()).toEqual([]);

        page.shapeData.set('q_events', JSON.stringify([{ name: 'No id' }, null, BELL]));
        (builder as any).loadEvents(page, modelDefinition);
        expect(modelDefinition.events.getAll().map(e => e.id)).toEqual(['ev-bell']);
        expect(storageAdapter.getEvents(page)).toHaveLength(3);
    });
});

describe('events reach the panels and the run', () => {
    function loaded(): ModelDefinition {
        const { builder, storageAdapter } = makeBuilder();
        const page = makeFakePage('page-1');
        storageAdapter.setEvents(page, [TRUCK, VAN, BELL] as any);
        const modelDefinition = makeModelDefinition();
        (builder as any).loadEvents(page, modelDefinition);
        return modelDefinition;
    }

    it('the model-root projection carries the events as plain records', () => {
        expect(projectModelRoot(loaded()).events).toEqual([TRUCK, VAN, BELL]);
        expect(projectModelRoot(makeModelDefinition()).events).toEqual([]);
        expect(projectModelRoot(null).events).toEqual([]);
    });

    it('the clean document sent to a run has the events, and none when the model has none', () => {
        const document = modelDefinitionToCleanDocument(loaded()) as unknown as Record<string, unknown>;
        expect(document.events).toEqual([TRUCK, VAN, BELL]);
        const bare = modelDefinitionToCleanDocument(makeModelDefinition()) as unknown as Record<string, unknown>;
        expect('events' in bare).toBe(false);
    });
});

describe('ModelManager.updateModelRoot events', () => {
    // An unversioned, unstamped page: the too-new write guard reads both and finds nothing.
    const PAGE = { id: 'page-1', shapeData: { get: () => undefined } } as any;

    function manager(saved: Record<string, unknown>): any {
        const { ModelManager } = require('../../src/core/ModelManager');
        const mm: any = Object.create(ModelManager.prototype);
        mm.storageAdapter = {
            setEvents: (_p: unknown, v: unknown) => { saved.events = v; },
            getEvents: () => [],
            getStorageFormat: () => null,
        };
        mm.debug = { debug: () => {}, error: () => {}, warn: () => {} };
        mm.changeTracker = {
            modelDefinitionDirty: false, validationDirty: false, lastModelDefinitionUpdate: 0,
            lastValidationUpdate: 0, pendingChanges: new Set<string>(),
        };
        return mm;
    }

    it('persists an events patch whole and invalidates the model definition', async () => {
        const saved: Record<string, unknown> = {};
        const mm = manager(saved);
        await mm.updateModelRoot({ events: [TRUCK, BELL] }, PAGE);
        expect(saved.events).toEqual([TRUCK, BELL]);
        expect(mm.changeTracker.modelDefinitionDirty).toBe(true);
    });

    it('persists an empty list, which is how the last event is deleted', async () => {
        const saved: Record<string, unknown> = {};
        await manager(saved).updateModelRoot({ events: [] }, PAGE);
        expect(saved.events).toEqual([]);
    });
});

describe('LucidVersionUpgrader events', () => {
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

    it('rolls a stored event list back on upgrade failure', async () => {
        const page = makeUpgradePage('page-1');
        const originalRaw = JSON.stringify([TRUCK]);
        page.shapeData.set('q_events', originalRaw);
        const upgrader = new LucidVersionUpgrader('2027.05.01');
        await (upgrader as any).beginUpgrade(page);
        page.shapeData.set('q_events', JSON.stringify([BELL]));
        await (upgrader as any).rollbackUpgrade(page);
        expect(page.shapeData.get('q_events')).toBe(originalRaw);
    });

    it('deletes an event list that did not exist before a rolled-back upgrade', async () => {
        const page = makeUpgradePage('page-2');
        const upgrader = new LucidVersionUpgrader('2027.05.01');
        await (upgrader as any).beginUpgrade(page);
        page.shapeData.set('q_events', JSON.stringify([BELL]));
        await (upgrader as any).rollbackUpgrade(page);
        expect(page.shapeData.get('q_events')).toBeUndefined();
    });

    it('leaves a stored event list as it was through a successful upgrade', async () => {
        const page = makeUpgradePage('page-3');
        const originalRaw = JSON.stringify([TRUCK, BELL]);
        page.shapeData.set('q_events', originalRaw);
        await (new LucidVersionUpgrader('2027.05.01') as any).performUpgrade(page);
        expect(page.shapeData.get('q_events')).toBe(originalRaw);
    });
});
