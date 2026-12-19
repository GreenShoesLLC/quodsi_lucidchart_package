// tests/model/reneging.storage.test.ts
//
// Reneging in Lucid (monorepo design _docs/engine_parity/designs/2026-12-18-reneging-part2-
// editors-design.md, step 5). The shared editors write, through accessor.updateShape:
//   - Activity `{ outlets: [...] }` (whole list, may become empty) and `{ reneging }`, cleared
//     with `{ reneging: undefined }` (it travels as clearedFields on the model-root batch);
//   - a Seize / Delay with Resource step's `reneging` inside `{ actions }` (stored whole);
//   - Connector `{ outletId }`, cleared with `{ outletId: undefined }` (it travels as the
//     cleared-field declaration on ELEMENT_UPDATE, see useReferenceDataAccessor).
// Every one must survive storage, a rebuild from shape data, and reach the clean document.

import { StorageAdapter } from '../../src/core/StorageAdapter';
import { ModelManager } from '../../src/core/ModelManager';
import { ActivityLucid, ACTIVITY_CLEARABLE_KEYS, activityStorageRemoveKeys } from '../../src/types/ActivityLucid';
import { ConnectorLucid, connectorStorageRemoveKeys } from '../../src/types/ConnectorLucid';
import { CLEARED_FIELDS_KEY } from '../../src/core/clearedFields';
import { resolveShapeWrites } from '../../src/core/messaging/shapeWrites';
import { summarizeConnector } from '../../src/core/referenceSummaries';
import { projectModelRoot } from '../../src/core/modelRootProjection';
import {
    SimulationObjectType, ModelDefinition, Model, PeriodUnit, SimulationTimeType, modelDefinitionToCleanDocument,
} from '@quodsi/lucid-shared';
import { makeFakeBlock, makeFakeLine, makeFakePage } from '../helpers/fakeProxies';

const OUTLET = { id: 'out-1', name: 'Gave up', kind: 'renege' as const };
const RENEGING = {
    triggers: [{ patience: { value: 10, unit: 'minutes' }, outletId: 'out-1' }],
};
const STEP_RENEGING = { triggers: [{ eventId: 'ev-close', probability: 0.5 }] };
const SEIZE = { type: 'seize', id: 'step-1', resourceRequirementId: 'req-1', reneging: STEP_RENEGING };

function overTheWire<T>(data: T): any {
    return JSON.parse(JSON.stringify(data));
}

function newManager(storage: StorageAdapter): ModelManager {
    const manager = new ModelManager(storage);
    (manager as any).modelDefinition = { model: { id: 'page-1', name: 'M' } };
    (manager as any).registerElement = async () => undefined;
    return manager;
}

function storedActivity(storage: StorageAdapter, extra: Record<string, unknown> = {}): any {
    const block = makeFakeBlock('act-1');
    storage.setElementData(block, { id: 'act-1', name: 'Checkout', capacity: 1, ...extra }, SimulationObjectType.Activity);
    return block;
}

function storedConnector(storage: StorageAdapter, extra: Record<string, unknown> = {}): any {
    const line = makeFakeLine('conn-1', {
        endpoint1: { x: 10, y: 10, connection: { id: 'act-1' } },
        endpoint2: { x: 20, y: 20, connection: { id: 'act-2' } },
    });
    storage.setElementData(
        line, { id: 'conn-1', name: 'A -> B', sourceId: 'act-1', targetId: 'act-2', weight: 1, ...extra },
        SimulationObjectType.Connector,
    );
    return line;
}

describe('an activity keeps its reneging, outlets and step reneging', () => {
    it('a rebuild from shape data carries them, and the clean document has them', () => {
        const storage = new StorageAdapter();
        const block = storedActivity(storage, { outlets: [OUTLET], reneging: RENEGING, actions: [SEIZE] });
        const activity = new ActivityLucid(block, storage).getSimulationObject();
        expect(activity.outlets).toEqual([OUTLET]);
        expect(activity.reneging).toEqual(RENEGING);
        expect((activity.actions[0] as any).reneging).toEqual(STEP_RENEGING);

        const json = activity.toJSON() as any;
        expect(json.outlets).toEqual([OUTLET]);
        expect(json.reneging.triggers[0].outletId).toBe('out-1');
        expect(json.actions[0].reneging).toEqual(STEP_RENEGING);

        const def = new ModelDefinition(new Model('page-1', 'M', 1, 1, PeriodUnit.MINUTES, SimulationTimeType.Clock));
        def.activities.add(activity);
        const doc = modelDefinitionToCleanDocument(def) as any;
        expect(doc.activities[0].outlets).toEqual([OUTLET]);
        expect(doc.activities[0].reneging.triggers).toHaveLength(1);
        expect(doc.activities[0].actions[0].reneging).toEqual(STEP_RENEGING);
        // The panels read them off the model-root projection.
        const projected = projectModelRoot(def).activities?.[0] as any;
        expect(projected.outlets).toEqual([OUTLET]);
        expect(projected.reneging).toEqual(RENEGING);
    });

    it('an empty outlets list reads as none', () => {
        const storage = new StorageAdapter();
        const activity = new ActivityLucid(storedActivity(storage, { outlets: [] }), storage).getSimulationObject();
        expect(activity.outlets).toBeUndefined();
        expect('outlets' in (activity.toJSON() as any)).toBe(false);
    });

    it('a write-back from the platform keeps them', () => {
        const storage = new StorageAdapter();
        const block = storedActivity(storage, { outlets: [OUTLET], reneging: RENEGING, actions: [SEIZE] });
        new ActivityLucid(block, storage).updateFromPlatform();
        const after = storage.getElementData<any>(block);
        expect(after.outlets).toEqual([OUTLET]);
        expect(after.reneging).toEqual(RENEGING);
        expect(after.actions[0].reneging).toEqual(STEP_RENEGING);
    });
});

describe('the panel save path stores and clears them', () => {
    it('reneging and outlets are clearable on an Activity, and a batch may clear them', () => {
        expect(ACTIVITY_CLEARABLE_KEYS).toEqual(expect.arrayContaining(['reneging', 'outlets']));
        expect(activityStorageRemoveKeys(['reneging'])).toEqual(['reneging']);
        const page = { allBlocks: new Map([['act-1', {}]]) };
        expect(() => resolveShapeWrites(
            [{ shapeId: 'act-1', type: 'Activity', patch: {}, clearedFields: ['reneging'] }],
            page, () => 'Activity',
        )).not.toThrow();
    });

    it('turning reneging Off removes the stored key, and nothing else', async () => {
        const storage = new StorageAdapter();
        const page = makeFakePage('page-1');
        const block = storedActivity(storage, { outlets: [OUTLET], reneging: RENEGING });
        // As modelRootHandler hands it over: the defined patch, the id, the declaration.
        const cleared = overTheWire({ reneging: undefined, id: 'act-1', [CLEARED_FIELDS_KEY]: ['reneging'] });
        await newManager(storage).saveElementData(block, cleared, SimulationObjectType.Activity, page);
        const after = storage.getElementData<any>(block);
        expect('reneging' in after).toBe(false);
        expect(after.outlets).toEqual([OUTLET]);
        expect(CLEARED_FIELDS_KEY in after).toBe(false);
    });

    it('an outlets list and a step section edit are stored whole, an empty list and a removed step reneging too', async () => {
        const storage = new StorageAdapter();
        const page = makeFakePage('page-1');
        const block = storedActivity(storage, { outlets: [OUTLET], actions: [SEIZE] });
        const manager = newManager(storage);
        const { reneging: _gone, ...seizeOff } = SEIZE;
        await manager.saveElementData(
            block, overTheWire({ id: 'act-1', outlets: [], actions: [{ ...SEIZE, reneging: undefined }] }),
            SimulationObjectType.Activity, page,
        );
        const after = storage.getElementData<any>(block);
        expect(after.outlets).toEqual([]);
        expect(after.actions).toEqual([seizeOff]);
        expect(new ActivityLucid(block, storage).getSimulationObject().outlets).toBeUndefined();
    });
});

describe('a connector keeps its outlet', () => {
    it('a rebuild carries outletId to the document, the summaries and a write-back', () => {
        const storage = new StorageAdapter();
        const line = storedConnector(storage, { outletId: 'out-1' });
        const lucid = new ConnectorLucid(line, storage);
        const connector = lucid.getSimulationObject();
        expect(connector.outletId).toBe('out-1');
        expect((connector.toJSON() as any).outletId).toBe('out-1');
        expect(summarizeConnector(connector).outletId).toBe('out-1');
        lucid.updateFromPlatform();
        expect(storage.getElementData<any>(line).outletId).toBe('out-1');
    });

    it('only outletId is clearable on a Connector', () => {
        expect(connectorStorageRemoveKeys(undefined)).toEqual([]);
        expect(connectorStorageRemoveKeys(['outletId', 'weight', 'name'])).toEqual(['outletId']);
    });

    it('the Outlet select sets it, and moving back to the normal outlet removes the key', async () => {
        const storage = new StorageAdapter();
        const page = makeFakePage('page-1');
        const line = storedConnector(storage);
        page.allLines.set(line.id, line);
        const manager = newManager(storage);

        await manager.saveElementData(line, overTheWire({ id: 'conn-1', outletId: 'out-1' }), SimulationObjectType.Connector, page);
        expect(storage.getElementData<any>(line).outletId).toBe('out-1');

        const cleared = overTheWire({ id: 'conn-1', [CLEARED_FIELDS_KEY]: ['outletId', 'weight'] });
        await manager.saveElementData(line, cleared, SimulationObjectType.Connector, page);
        const after = storage.getElementData<any>(line);
        expect('outletId' in after).toBe(false);
        expect(after.weight).toBe(1);
        expect(CLEARED_FIELDS_KEY in after).toBe(false);
        expect(new ConnectorLucid(line, storage).getSimulationObject().outletId).toBeUndefined();
    });

    it('silence is not a clear', async () => {
        const storage = new StorageAdapter();
        const page = makeFakePage('page-1');
        const line = storedConnector(storage, { outletId: 'out-1' });
        page.allLines.set(line.id, line);
        await newManager(storage).saveElementData(
            line, overTheWire({ id: 'conn-1', weight: 3, outletId: undefined }), SimulationObjectType.Connector, page,
        );
        expect(storage.getElementData<any>(line).outletId).toBe('out-1');
    });
});
