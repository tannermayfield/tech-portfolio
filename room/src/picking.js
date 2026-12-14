// What a click or tap on the room means. Mouse and pen hover to see names, so a click opens.
// Touch can't hover: the first tap names the object and a second tap on it opens it.
export function tapAction({pointerType, id, lastTapId, interactive}) {
  if (!id) return 'clear';
  if (pointerType !== 'touch') return interactive ? 'open' : 'none';
  return interactive && id === lastTapId ? 'open' : 'name';
}

export const labelFor = object =>
  !object.interactive && object.status ? `${object.name} · ${object.status}` : object.name;
