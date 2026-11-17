// THE ONE PLACE where the UI picks its service implementations. Nothing else in the UI imports
// a service module directly.
//
// Current state: all three are the REAL modules.
//   simulation    -> app/src/sim     (backend agent: workers + wasm engine)
//   data          -> app/src/data    (database agent)
//   scenarioStore -> app/src/store   (database agent)
//
// To fall back to the mocks (e.g. UI work without a built engine), replace a line with:
//   export const simulation: SimulationApi = createMockSimulation();   // ./mocks/simulation
//   export const data: DataApi = createMockData();                     // ./mocks/data
//   export const scenarioStore: ScenarioStore = createMockStore();     // ./mocks/store
// and set USING_MOCK_SIMULATION accordingly.

export { simulation } from "../sim";
export { data } from "../data";
export { scenarioStore } from "../store";

export const USING_MOCK_SIMULATION = false;
