// tests/model/balking.storage.test.ts
//
// Balking in Lucid (monorepo design _docs/engine_parity/designs/2026-12-18-balking-part2-
// editors-design.md, step 3). The shared editors write, through accessor.updateShape:
//   - Activity `{ balking }` from the Basic tab, cleared with `{ balking: undefined }` (it travels
//     as clearedFields on the model-root batch);
//   - its balk outlets in `{ outlets: [...] }` (stored whole, beside renege outlets);
//   - Connector `{ outletId }` naming a balk outlet (as for renege outlets).
// Every one must survive storage, a rebuild from shape data, and reach the clean document.

import { StorageAdapter } from '../../src/core/StorageAdapter';
import { ModelManager } from '../../src/core/ModelManager';
import { ActivityLucid, ACTIVITY_CLEARABLE_KEYS, activityStorageRemoveKeys } from '../../src/types/ActivityLucid';
import { CLEARED_FIELDS_KEY } from '../../src/core/clearedFields';
import { resolveShapeWrites } from '../../src/core/messaging/shapeWrites';
import { projectModelRoot } from '../../src/core/modelRootProjection';
import {
    SimulationObjectType, ModelDefinition, Model, PeriodUnit, SimulationTimeType, modelDefinitionToCleanDocument,
} from '@quodsi/lucid-shared';
import { makeFakeBlock, makeFakePage } from '../helpers/fakeProxies';

const BALK_OUTLET = { id: 'walk-in', name: 'Walk-in clinic', kind: 'balk' as const };
const RENEGE_OUTLET = { id: 'gave-up', name: 'Gave up', kind: 'renege' as const };
const BALKING = { whenLineAtLeast: 6, probability: 0.7, outletId: 'walk-in' };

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
    storage.setElementData(
        block, { id: 'act-1', name: 'Doctor', capacity: 2, inboundCapacity: 20, ...extra },
        SimulationObjectType.Activity,
    );
    return block;
}

describe('an activity keeps its balking and balk outlets', () => {
    it('a rebuild from shape data carries them, and the clean document has them', () => {
        const storage = new StorageAdapter();
        const block = storedActivity(storage, { outlets: [RENEGE_OUTLET, BALK_OUTLET], balking: BALKING });
        const activity = new ActivityLucid(block, storage).getSimulationObject();
        expect(activity.balking).toEqual(BALKING);
        expect(activity.outlets).toEqual([RENEGE_OUTLET, BALK_OUTLET]);

        const def = new ModelDefinition(new Model('page-1', 'M', 1, 1, PeriodUnit.MINUTES, SimulationTimeType.Clock));
        def.activities.add(activity);
        const doc = modelDefinitionToCleanDocument(def) as any;
        expect(doc.activities[0].balking).toEqual(BALKING);
        expect(doc.activities[0].outlets).toEqual([RENEGE_OUTLET, BALK_OUTLET]);
        // The panels read it off the model-root projection.
        const projected = projectModelRoot(def).activities?.[0] as any;
        expect(projected.balking).toEqual(BALKING);
    });

    it('the full form round-trips too', () => {
        const storage = new StorageAdapter();
        const activity = new ActivityLucid(storedActivity(storage, { balking: { when: 'full' } }), storage)
            .getSimulationObject();
        expect((activity.toJSON() as any).balking).toEqual({ when: 'full' });
    });

    it('a write-back from the platform keeps them', () => {
        const storage = new StorageAdapter();
        const block = storedActivity(storage, { outlets: [BALK_OUTLET], balking: BALKING });
        new ActivityLucid(block, storage).updateFromPlatform();
        const after = storage.getElementData<any>(block);
        expect(after.balking).toEqual(BALKING);
        expect(after.outlets).toEqual([BALK_OUTLET]);
    });
});

describe('the panel save path stores and clears balking', () => {
    it('balking is clearable on an Activity, and a batch may clear it', () => {
        expect(ACTIVITY_CLEARABLE_KEYS).toEqual(expect.arrayContaining(['balking']));
        expect(activityStorageRemoveKeys(['balking'])).toEqual(['balking']);
        const page = { allBlocks: new Map([['act-1', {}]]) };
        expect(() => resolveShapeWrites(
            [{ shapeId: 'act-1', type: 'Activity', patch: {}, clearedFields: ['balking'] }],
            page, () => 'Activity',
        )).not.toThrow();
    });

    it('setting it stores the rule; Never removes the stored key, and nothing else', async () => {
        const storage = new StorageAdapter();
        const page = makeFakePage('page-1');
        const block = storedActivity(storage, { outlets: [BALK_OUTLET] });
        const manager = newManager(storage);

        await manager.saveElementData(block, overTheWire({ id: 'act-1', balking: BALKING }), SimulationObjectType.Activity, page);
        expect(storage.getElementData<any>(block).balking).toEqual(BALKING);

        const cleared = overTheWire({ balking: undefined, id: 'act-1', [CLEARED_FIELDS_KEY]: ['balking'] });
        await manager.saveElementData(block, cleared, SimulationObjectType.Activity, page);
        const after = storage.getElementData<any>(block);
        expect('balking' in after).toBe(false);
        expect(after.outlets).toEqual([BALK_OUTLET]);
        expect(after.inboundCapacity).toBe(20);
        expect(CLEARED_FIELDS_KEY in after).toBe(false);
    });

    it('silence is not a clear', async () => {
        const storage = new StorageAdapter();
        const page = makeFakePage('page-1');
        const block = storedActivity(storage, { balking: BALKING });
        await newManager(storage).saveElementData(
            block, overTheWire({ id: 'act-1', capacity: 3, balking: undefined }), SimulationObjectType.Activity, page,
        );
        expect(storage.getElementData<any>(block).balking).toEqual(BALKING);
    });
});
