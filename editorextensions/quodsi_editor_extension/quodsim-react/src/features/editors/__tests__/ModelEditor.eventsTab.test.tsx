// The shared Model editor's Events tab in Lucid's host (monorepo spec
// 2026-12-10 named-model-events part 2, step 7): the tab shows at Advanced
// because the Lucid accessor stores events, lists the events the host
// projects, and a new event writes through the REAL LucidModelStateAccessor
// (only the transport is faked, see modelEditorSeam) as a whole `events` list.
import { screen, fireEvent, act, cleanup } from "@testing-library/react";
import { setPreview, setView } from "quodsi_studio/platforms/shared";
import { createLucidModelStateAccessor } from "../../../adapters/LucidModelStateAccessor";
import { definition, mountModelEditor } from "./modelEditorSeam";

vi.mock("../../../messaging/MessageProvider", () => ({
  useMessaging: () => ({ app: { panelType: "model" }, selection: {}, sendMessage: vi.fn() }),
}));

const TRUCK = { id: "ev-truck", name: "Truck arrived", timer: { every: { unit: "hours", value: 4 } } };

describe("Model editor — Events tab in Lucid", () => {
  // Events is a preview feature (spec 2026-12-17): the tab needs its switch too.
  beforeEach(() => { setView("advanced"); setPreview("events", true); });
  afterEach(() => { cleanup(); setView("basic"); setPreview("events", false); });

  it("the Lucid accessor stores events only where it can write the model root", () => {
    const deps = {
      save: vi.fn().mockResolvedValue(undefined),
      getModelDefinition: () => ({}),
      onModelChanged: () => () => {},
    };
    expect(createLucidModelStateAccessor(deps).storesEvents).toBeUndefined();
    expect(createLucidModelStateAccessor({ ...deps, saveModel: vi.fn().mockResolvedValue(undefined) }).storesEvents).toBe(true);
  });

  it("stores Tripwires, State limits and a capacity State where it can write the model root (Tripwires design, step 6)", () => {
    const deps = {
      save: vi.fn().mockResolvedValue(undefined),
      getModelDefinition: () => ({}),
      onModelChanged: () => () => {},
    };
    expect(createLucidModelStateAccessor(deps).storesTripwires).toBeUndefined();
    expect(createLucidModelStateAccessor({ ...deps, saveModel: vi.fn().mockResolvedValue(undefined) }).storesTripwires).toBe(true);
  });

  it("stores reneging where it can write the model root, with no server capability (reneging part 2, step 5)", () => {
    const deps = {
      save: vi.fn().mockResolvedValue(undefined),
      getModelDefinition: () => ({}),
      onModelChanged: () => () => {},
    };
    expect(createLucidModelStateAccessor(deps).storesReneging).toBeUndefined();
    expect(createLucidModelStateAccessor({ ...deps, saveModel: vi.fn().mockResolvedValue(undefined) }).storesReneging).toBe(true);
  });

  it("shows the Events tab with the events stored on the page", () => {
    mountModelEditor(definition({ events: [TRUCK] }));
    fireEvent.click(screen.getByRole("tab", { name: "Events" }));
    expect(screen.getByText("Truck arrived")).toBeInTheDocument();
    expect(screen.getByText("Every 4 hours")).toBeInTheDocument();
  });

  it("hides the Events tab below the Advanced view", () => {
    setView("intermediate");
    mountModelEditor(definition({ events: [] }));
    expect(screen.queryByRole("tab", { name: "Events" })).toBeNull();
  });

  it("adding an event sends the whole events list as a model-root update", async () => {
    const { transport, source } = mountModelEditor(definition({ events: [TRUCK] }));
    fireEvent.click(screen.getByRole("tab", { name: "Events" }));
    fireEvent.click(screen.getByRole("button", { name: /Add Event/ }));
    fireEvent.change(screen.getByPlaceholderText("Event name, e.g. Truck arrived"), { target: { value: "Bell" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await act(async () => {
      await source.flush();
    });

    const sent = transport.send.mock.calls.map((c) => c[0] as Record<string, unknown>);
    const merged = Object.assign({}, ...sent) as { events?: Array<{ id: string; name: string; timer?: unknown }> };
    expect(merged.events?.map((e) => e.name)).toEqual(["Truck arrived", "Bell"]);
    expect(merged.events?.[0]).toEqual(TRUCK);
    expect(merged.events?.[1].timer).toBeUndefined();
  });
});
