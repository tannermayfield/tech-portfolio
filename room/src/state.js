// The room's modes. A pure reducer: events that don't apply return the same state object,
// so a double click mid-flight or an Esc in the room is simply ignored.
//
//   loading → room → flying → focused → app
//                      ↘ back   ↘ back   ↘ back → returning → room
export const initialState = Object.freeze({mode: 'loading', focusId: null});

const TRANSITIONS = {
  loading: {loaded: s => ({...s, mode: 'room'}), failed: s => ({...s, mode: 'error'})},
  room: {focus: (s, e) => ({mode: 'flying', focusId: e.id})},
  flying: {arrived: s => ({...s, mode: 'focused'}), back: s => ({...s, mode: 'returning'})},
  focused: {open: s => ({...s, mode: 'app'}), back: s => ({...s, mode: 'returning'})},
  app: {back: s => ({...s, mode: 'returning'})},
  returning: {arrived: () => ({mode: 'room', focusId: null})},
  error: {},
};

export function reduce(state, event) {
  const step = TRANSITIONS[state.mode]?.[event.type];
  return step ? step(state, event) : state;
}
