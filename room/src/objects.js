// Every object in the room that a visitor can point at. Adding an object to the room is
// adding one entry here plus its named nodes in the Blender export.
//
// RoomObject = {id, name, area: 'projects'|'data'|'about'|'play', interactive, status?, open?}
// `status: 'In development'` marks an object that is in the room but not clickable yet.

export const AREAS = [
  {id: 'projects', label: 'Projects'},
  {id: 'data', label: 'Data'},
  {id: 'about', label: 'About'},
  {id: 'play', label: 'Play'},
];

export const OBJECTS = [
  {id: 'sessiontv', name: 'SessionTV', area: 'projects', interactive: true, open: {type: 'app', url: '/session-tv/', title: 'SessionTV'}},
];

export const getObject = id => OBJECTS.find(object => object.id === id);

// The menu lists only areas that have something to open, in the fixed AREAS order.
export function menuAreas(objects) {
  return AREAS
    .map(area => ({...area, objects: objects.filter(object => object.area === area.id && object.interactive)}))
    .filter(area => area.objects.length);
}
