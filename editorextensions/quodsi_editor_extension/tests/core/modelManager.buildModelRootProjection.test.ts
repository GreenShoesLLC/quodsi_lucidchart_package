// tests/core/modelManager.buildModelRootProjection.test.ts
//
// Final fix wave, item 5a: buildModelRootProjection(page) ignored its `page`
// argument and always read `this.currentPage` (via getModelDefinition() ->
// ensureModelDefinition()), while its sibling updateModelRoot(patch, page)
// already honours the page it's given. Across a page switch, a caller that
// passes a DIFFERENT page than the one ModelManager currently has cached got
// that OTHER page's projection back, silently.
//
// Mirrors modelManager.updateModelRoot.test.ts's harness style:
// Object.create(ModelManager.prototype) + hand-set fields, real prototype
// methods (setCurrentPage, markModelDirty) doing the actual work.

describe('ModelManager.buildModelRootProjection', () => {
  function harness(opts?: { entities?: unknown[] }) {
    const changeTracker = {
      modelDefinitionDirty: false,
      validationDirty: false,
      lastModelDefinitionUpdate: 0,
      lastValidationUpdate: 0,
      pendingChanges: new Set<string>(),
    };
    const { ModelManager } = require('../../src/core/ModelManager');
    const mm: any = Object.create(ModelManager.prototype);
    mm.changeTracker = changeTracker;
    mm.debug = { debug: () => {}, error: () => {} };
    mm.currentPage = { id: 'page-A' };

    // Stub getModelDefinition to return a projection keyed off whichever
    // page is CURRENT at call time -- proves buildModelRootProjection reads
    // the model for the page it was told to switch to, not whatever page
    // was cached before the call.
    const defsByPage: Record<string, any> = {
      'page-A': {
        generators: {
          getAll: () => [
            {
              id: 'gen-a',
              name: 'A',
              levers: [],
              entityId: 'e',
              mode: 'SCHEDULED',
              arrivalScheduleId: 'as-a',
              routing: 'probability',
              interarrivalTime: { value: 10, unit: 'minutes' },
              initialStates: [{ stateId: 'st-a', operation: 'assign', expression: 'rand()', value: 9 }],
              x: 100,
            },
          ],
        },
        arrivalPatterns: { getAll: () => [] },
        arrivalSchedules: { getAll: () => [{ id: 'as-a', name: 'Schedule A', toJSON: () => ({ id: 'as-a', name: 'Schedule A' }) }] },
        // Work schedules (spec 2026-08-27). Serialized via toJSON like every
        // other model-level list -- the class carries a `type` field the
        // wire has no slot for, and toJSON() is what drops it.
        workSchedules: {
          getAll: () => [
            {
              id: 'ws-a',
              name: 'Nursing team',
              type: 'None',
              toJSON: () => ({
                id: 'ws-a',
                name: 'Nursing team',
                pattern: [{ days: ['mon'], start: '07:00', end: '15:00', capacity: 3 }],
              }),
            },
          ],
        },
        // Activity rows are the referenceDataBuilder SUMMARY (spec 2026-09-12
        // §1) plus the work-schedule link, arrival links and levers: the Model
        // editor's tabs count usage, delete impact and levers off them.
        // Plain rows (no toJSON) copy their own fields onto the projection
        // (spec 2026-09-13 lucid-shape-writes §1).
        activities: {
          getAll: () => [
            {
              id: 'act-triage',
              name: 'Triage',
              workScheduleId: 'ws-a',
              capacity: 3,
              routing: 'probability',
              actions: [
                { id: 'seize-1', type: 'seize', resourceRequirementId: 'req-custom', modifications: [{ stateId: 'st-a', operation: 'assign', expression: 'x + 1', value: 3 }] },
                { id: 'branch-1', type: 'branch', condition: 'noise', ifTrue: [{ id: 'release-1', type: 'release', resourceRequirementId: 'req-custom' }], ifFalse: [] },
                { id: 'loop-1', type: 'loop', actions: [{ id: 'delay-1', type: 'delay', duration: { value: 5, unit: 'minutes' } }] },
              ],
              sourceConfig: { entityId: 'ent-a', arrivalPatternId: 'ap-self', initialStates: [{ stateId: 'st-a', operation: 'assign', value: 1 }] },
              failureProperties: { enabled: true, repairResourceRequirementId: 'req-custom' },
              levers: [{ leverId: 'lv-1', propertyName: 'SEIZE_PRIORITY', actionId: 'seize-1' }],
            },
            { id: 'act-xray', name: 'X-ray' },
          ],
        },
        entities: { getAll: () => opts?.entities ?? [{ id: 'ent-a', name: 'Patient', description: 'noise' }] },
        states: {
          getAll: () => [
            { id: 'st-a', name: 'Priority', componentType: 'model', dataType: 'NUMBER', initialValue: 0, description: 'triage', collectStatistics: true, type: 'None' },
          ],
        },
        // Plan 2b, Task 7: a shape-linked resource (shapeId + shapeLabel
        // stamped the way the builder stamps them), a lane-linked one
        // (laneRef, no shapeId), and an unclaimed one (neither) -- proves
        // the projection carries exactly the link markers each resource
        // actually has, not a fixed shape. financialProperties mimics the
        // real Resource.financialProperties contract (a toJSON()-bearing
        // object), matching Step 2's `fp?.toJSON ? fp.toJSON() : fp`.
        resources: {
          getAll: () => [
            {
              id: 'res-nurse',
              name: 'Nurse',
              capacity: 2,
              workScheduleId: 'ws-a',
              description: 'RN staff',
              financialProperties: {
                toJSON: () => ({ enabled: true, costPerSeize: 5, costPerHourUtilized: 40, costPerHourIdle: 0 }),
              },
              levers: [],
              shapeId: 'blk-1',
              shapeLabel: 'Nurse Station',
            },
            {
              id: 'res-doctor',
              name: 'Doctor',
              capacity: 1,
              laneRef: { blockId: 'blk-2', laneId: 'lane-1' },
            },
            {
              id: 'res-tech',
              name: 'Tech',
              capacity: 1,
            },
          ],
        },
        // One custom requirement (references res-nurse) plus one
        // auto-derived requirement (id === resource id, res-tech) -- proves
        // resourceRequirements carries both kinds, serialized via toJSON.
        resourceRequirements: {
          getAll: () => [
            {
              toJSON: () => ({
                id: 'req-custom',
                name: 'Nurse or Doctor',
                rootClause: { id: 'clause-1', mode: 'require_any', requests: [{ resourceId: 'res-nurse' }, { resourceId: 'res-doctor' }], clauses: [] },
              }),
            },
            {
              toJSON: () => ({
                id: 'res-tech',
                name: 'Tech',
                rootClause: { id: 'clause-1', mode: 'require_all', requests: [{ resourceId: 'res-tech' }], clauses: [] },
              }),
            },
          ],
        },
        connectors: {
          getAll: () => [
            {
              id: 'con-1', name: 'To X-ray', sourceId: 'act-triage', targetId: 'act-xray', weight: 2, priority: 1,
              entityId: 'ent-a', condition: { stateId: 'st-a', comparison: 'eq', value: 1 },
              actions: [{ id: 'assign-1', type: 'assign', modifications: [{ stateId: 'st-a', operation: 'assign', expression: 'y' }] }],
              levers: [{ leverId: 'lv-2', propertyName: 'CONNECTOR_WEIGHT' }],
              sourceX: 10, sourceY: 20, targetX: 30, targetY: 40, path: [[10, 20], [30, 40]],
            },
          ],
        },
        model: {
          id: 'model-a', name: 'Clinic', description: 'desc', replications: 3, seed: 42,
          timeUnit: 'minutes', timeMode: 'calendar',
          warmupTime: { value: 1, unit: 'hours' }, runTime: { value: 8, unit: 'hours' },
          warmupDateTime: null, startDateTime: new Date('2026-06-01T08:00:00.000Z'),
          levers: [{ leverId: 'lv-m', propertyName: 'REPLICATIONS' }],
          scenarios: ['noise'], type: 'Model',
        },
      },
      'page-B': {
        generators: { getAll: () => [{ id: 'gen-b', name: 'B', levers: [], entityId: 'e', mode: 'FREQUENCY' }] },
        arrivalPatterns: { getAll: () => [] },
        arrivalSchedules: { getAll: () => [] },
        workSchedules: { getAll: () => [] },
        activities: { getAll: () => [] },
        connectors: { getAll: () => [] },
        entities: { getAll: () => [] },
        states: { getAll: () => [] },
        resources: { getAll: () => [] },
        resourceRequirements: { getAll: () => [] },
        model: {},
      },
    };
    mm.getModelDefinition = async () => defsByPage[mm.currentPage.id];

    return { mm, changeTracker };
  }

  it('reads the passed page, not the previously-cached currentPage, when they differ', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-B' });

    expect(projection.generators).toEqual([
      expect.objectContaining({ id: 'gen-b' }),
    ]);
    expect(mm.currentPage.id).toBe('page-B');
  });

  // Work schedules (spec 2026-08-27 §3.1 / §6). The consuming end is Studio's
  // WorkSchedulesEditor / WorkScheduleModal / CapacitySourcePicker, every one
  // of which reads `modelDefinition.workSchedules` defensively (`?? []`) --
  // so an omission here renders an EMPTY Schedules tab and a picker stuck on
  // "Fixed capacity" rather than throwing. That is the same silent shape as
  // the duplicate-schedule trap `arrivalScheduleId` documents below.
  it('includes workSchedules in the projection, serialized via toJSON', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.workSchedules).toEqual([
      {
        id: 'ws-a',
        name: 'Nursing team',
        pattern: [{ days: ['mon'], start: '07:00', end: '15:00', capacity: 3 }],
      },
    ]);
    // toJSON() is what drops the class `type` tag the engine's extra="forbid"
    // parser has no slot for -- projecting the live object would leak it.
    expect('type' in (projection.workSchedules as any[])[0]).toBe(false);
  });

  it('projects workScheduleId on resource rows', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.resources).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'res-nurse', workScheduleId: 'ws-a' })]),
    );
    // An unlinked resource carries no link -- absence IS "fixed capacity".
    const tech = (projection.resources as any[]).find(r => r.id === 'res-tech');
    expect(tech.workScheduleId).toBeUndefined();
  });

  it('projects activities as full records over the summary, keeping the work-schedule link, arrival links and levers', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.activities).toEqual([
      {
        id: 'act-triage',
        name: 'Triage',
        workScheduleId: 'ws-a',
        capacity: 3,
        routing: 'probability',
        actions: [
          { id: 'seize-1', type: 'seize', resourceRequirementId: 'req-custom', modifications: [{ stateId: 'st-a', operation: 'assign', expression: 'x + 1', value: 3 }] },
          { id: 'branch-1', type: 'branch', condition: 'noise', ifTrue: [{ id: 'release-1', type: 'release', resourceRequirementId: 'req-custom' }], ifFalse: [] },
          { id: 'loop-1', type: 'loop', actions: [{ id: 'delay-1', type: 'delay', duration: { value: 5, unit: 'minutes' } }] },
        ],
        sourceConfig: { entityId: 'ent-a', arrivalPatternId: 'ap-self', initialStates: [{ stateId: 'st-a', operation: 'assign', value: 1 }] },
        failureProperties: { enabled: true, repairResourceRequirementId: 'req-custom' },
        levers: [{ leverId: 'lv-1', propertyName: 'SEIZE_PRIORITY', actionId: 'seize-1' }],
      },
      { id: 'act-xray', name: 'X-ray', actions: [], levers: [] },
    ]);
  });

  // Spec 2026-09-13 lucid-shape-writes §1: the shared Activity/Generator
  // editors read full records off the snapshot. Real domain instances
  // serialize themselves with toJSON(); the projection lays that over the
  // summary so every summary key stays for today's consumers.
  it('projects activities and generators as full records when the domain objects serialize themselves', async () => {
    const { mm } = harness();
    const empty = { getAll: () => [] };
    mm.getModelDefinition = async () => ({
      generators: {
        getAll: () => [{
          id: 'gen-f', name: 'F', mode: 'FREQUENCY', levers: [],
          toJSON: () => ({
            id: 'gen-f', name: 'F', entityId: 'e', batchSize: 5, maxCycles: 3, maxEntities: 0,
            startDelay: { value: 2, unit: 'minutes' }, interarrivalTime: { value: 10, unit: 'minutes' },
          }),
        }],
      },
      activities: {
        getAll: () => [{
          id: 'act-f', name: 'Full', levers: [],
          toJSON: () => ({
            id: 'act-f', name: 'Full', capacity: 4, inboundCapacity: 2, outboundCapacity: 6,
            queueRanking: { stateId: 'st-a', order: 'ascending' },
            financialProperties: { enabled: true, fixedCost: 5 },
            failureProperties: { enabled: true, repairResourceRequirementId: 'req-x', mtbfDuration: { value: 8, unit: 'hours' } },
            actions: [{ id: 'seize-1', type: 'seize', resourceRequirementId: 'req-x', priority: 3 }],
          }),
        }],
      },
      arrivalPatterns: empty, arrivalSchedules: empty, workSchedules: empty, connectors: empty,
      entities: empty, states: empty, resources: empty, resourceRequirements: empty, model: {},
    });

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.activities).toEqual([
      expect.objectContaining({
        id: 'act-f', capacity: 4, inboundCapacity: 2, outboundCapacity: 6,
        queueRanking: { stateId: 'st-a', order: 'ascending' },
        financialProperties: { enabled: true, fixedCost: 5 },
        failureProperties: { enabled: true, repairResourceRequirementId: 'req-x', mtbfDuration: { value: 8, unit: 'hours' } },
        actions: [{ id: 'seize-1', type: 'seize', resourceRequirementId: 'req-x', priority: 3 }],
        levers: [],
      }),
    ]);
    expect(projection.generators).toEqual([
      expect.objectContaining({
        id: 'gen-f', batchSize: 5, maxCycles: 3, maxEntities: 0, startDelay: { value: 2, unit: 'minutes' },
      }),
    ]);
  });

  it('projects connectors as geometry-free summaries', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.connectors).toEqual([
      {
        id: 'con-1', name: 'To X-ray', sourceId: 'act-triage', targetId: 'act-xray', weight: 2, priority: 1,
        entityId: 'ent-a', condition: { stateId: 'st-a', comparison: 'eq', value: 1 },
        actions: [{ id: 'assign-1', type: 'assign', modifications: [{ stateId: 'st-a', operation: 'assign', expression: 'y' }] }],
        levers: [{ leverId: 'lv-2', propertyName: 'CONNECTOR_WEIGHT' }],
      },
    ]);
  });

  it('projects generators with their initial states, routing and interarrival time', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.generators).toEqual([
      {
        id: 'gen-a', name: 'A', levers: [], entityId: 'e', mode: 'SCHEDULED', arrivalScheduleId: 'as-a',
        routing: 'probability', interarrivalTime: { value: 10, unit: 'minutes' },
        initialStates: [{ stateId: 'st-a', operation: 'assign', expression: 'rand()', value: 9 }],
        x: 100,
      },
    ]);
  });

  it("projects the model's own fields flat and under `model`: ISO dates, null for unset, never scenarios or type", async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    const fields = {
      id: 'model-a', name: 'Clinic', description: 'desc', replications: 3, seed: 42,
      timeUnit: 'minutes', timeMode: 'calendar',
      warmupTime: { value: 1, unit: 'hours' }, runTime: { value: 8, unit: 'hours' },
      warmupDateTime: null, startDateTime: '2026-06-01T08:00:00.000Z', finishDateTime: null,
      levers: [{ leverId: 'lv-m', propertyName: 'REPLICATIONS' }],
    };
    expect(projection).toMatchObject(fields);
    expect(projection.model).toEqual(fields);
    expect('scenarios' in projection).toBe(false);
    expect('scenarios' in projection.model).toBe(false);
    expect('type' in projection.model).toBe(false);
  });

  it('includes arrivalSchedules in the projection, serialized via toJSON', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.arrivalSchedules).toEqual([{ id: 'as-a', name: 'Schedule A' }]);
  });

  // The three fields ScheduleModal reads that this projection did NOT carry
  // until 2026-08-19. Each read on the consuming side is defensive (`?? []`,
  // `?.`), so their absence rendered an empty schedule table and empty
  // Entity/State dropdowns instead of throwing -- and the modal's first edit
  // then minted a duplicate schedule and orphaned the linked one. The
  // consuming half is covered by the REAL ScheduleModal render in
  // quodsim-react/src/features/schedule/__tests__/
  // ScheduleModal.projection.test.tsx; this asserts the producing half still
  // goes through ModelManager.
  it('projects the generator arrivalScheduleId -- SCHEDULED counterpart to arrivalPatternId', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.generators[0]).toHaveProperty('arrivalScheduleId', 'as-a');
  });

  it('projects entities as id + name + description, and states as full rows without the class tag', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.entities).toEqual([{ id: 'ent-a', name: 'Patient', description: 'noise' }]);
    // Full rows since 2026-09-12: the Model editor's States tab edits them.
    expect(projection.states).toEqual([
      { id: 'st-a', name: 'Priority', componentType: 'model', dataType: 'NUMBER', initialValue: 0, description: 'triage', collectStatistics: true },
    ]);
  });

  it('projects a helper entity with its role and leaves a flow entity unchanged', async () => {
    const { mm } = harness({
      entities: [
        { id: 'ent-a', name: 'Patient', description: 'noise', role: 'flow' },
        { id: 'ent-cart', name: 'Cart', role: 'helper' },
      ],
    });

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.entities).toEqual([
      { id: 'ent-a', name: 'Patient', description: 'noise' },
      { id: 'ent-cart', name: 'Cart', role: 'helper' },
    ]);
  });

  // Plan 2b, Task 7: projectModelRoot maps def.resources.getAll() to rows
  // carrying id/name/capacity/description/financialProperties/levers plus
  // the transient shapeId/shapeLabel/laneRef markers -- present ONLY on the
  // resource that actually has them. The consuming half (ResourcesEditor
  // reading these markers for its status column) is covered by the REAL
  // render in quodsim-react/src/features/editors/__tests__/
  // ResourcesTab.projection.test.tsx; this pins the producing half.
  it('projects resources with exactly the link markers each one carries', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.resources).toHaveLength(3);

    const nurse = projection.resources.find((r: any) => r.id === 'res-nurse');
    expect(nurse).toMatchObject({
      id: 'res-nurse',
      name: 'Nurse',
      capacity: 2,
      description: 'RN staff',
      financialProperties: { enabled: true, costPerSeize: 5, costPerHourUtilized: 40, costPerHourIdle: 0 },
      shapeId: 'blk-1',
      shapeLabel: 'Nurse Station',
    });
    expect(nurse.laneRef).toBeUndefined();

    const doctor = projection.resources.find((r: any) => r.id === 'res-doctor');
    expect(doctor).toMatchObject({ id: 'res-doctor', name: 'Doctor', laneRef: { blockId: 'blk-2', laneId: 'lane-1' } });
    expect(doctor.shapeId).toBeUndefined();
    expect(doctor.shapeLabel).toBeUndefined();

    const tech = projection.resources.find((r: any) => r.id === 'res-tech');
    expect(tech).toMatchObject({ id: 'res-tech', name: 'Tech' });
    expect(tech.shapeId).toBeUndefined();
    expect(tech.laneRef).toBeUndefined();
  });

  it('projects resourceRequirements -- the custom requirement plus the derived auto -- serialized via toJSON', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.resourceRequirements).toEqual([
      {
        id: 'req-custom',
        name: 'Nurse or Doctor',
        rootClause: { id: 'clause-1', mode: 'require_any', requests: [{ resourceId: 'res-nurse' }, { resourceId: 'res-doctor' }], clauses: [] },
      },
      {
        id: 'res-tech',
        name: 'Tech',
        rootClause: { id: 'clause-1', mode: 'require_all', requests: [{ resourceId: 'res-tech' }], clauses: [] },
      },
    ]);
  });

  it('returns an empty projection -- entities, states, resources and resourceRequirements included -- when the page has no model', async () => {
    const { mm } = harness();
    mm.getModelDefinition = async () => null;

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection).toEqual({
      pageId: 'page-A',
      warmupDateTime: null,
      startDateTime: null,
      finishDateTime: null,
      levers: [],
      generators: [],
      arrivalPatterns: [],
      arrivalSchedules: [],
      workSchedules: [],
      events: [],
      tripwires: [],
      activities: [],
      connectors: [],
      entities: [],
      states: [],
      resources: [],
      resourceRequirements: [],
      model: { warmupDateTime: null, startDateTime: null, finishDateTime: null, levers: [] },
    });
  });

  it('does not force a cache-dirty rebuild when the passed page matches currentPage', async () => {
    const { mm, changeTracker } = harness();

    await mm.buildModelRootProjection({ id: 'page-A' });

    expect(changeTracker.modelDefinitionDirty).toBe(false);
  });

  it('marks the cache dirty (via setCurrentPage) when switching to a different page', async () => {
    const { mm, changeTracker } = harness();

    await mm.buildModelRootProjection({ id: 'page-B' });

    expect(changeTracker.modelDefinitionDirty).toBe(true);
  });

  // Page guard (spec 2026-09-11): every snapshot names the page it was built
  // for, so a write based on it can be refused if the user switched pages.
  it('stamps the projection with the page it was built for', async () => {
    const { mm } = harness();

    const projection = await mm.buildModelRootProjection({ id: 'page-A' });

    expect(projection.pageId).toBe('page-A');
  });
});
