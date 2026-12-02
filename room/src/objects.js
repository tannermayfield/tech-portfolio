// Every object in the room that a visitor can point at, and the Quick Views that turn to each part
// of the room. Adding an object to the room is adding one entry here plus its named nodes in the
// Blender export.
//
// RoomObject = {id, name, area: a VIEWS id, interactive, status?, open?}
// `status: 'In development'` marks an object that is in the room but not clickable yet.

// yaw: degrees from facing the TV, positive to the left, as seen from the middle of the room where the
// visitor stands (blender/build_room.py Spawn; the furniture is placed in blender/furnish.py). The toolbar
// sits top left, so About Me and Fun Clicks turn a little past their subjects to keep them clear of it.
export const VIEWS = [
  {id: 'about', label: 'About Me', yaw: 40},                 // the About Me board, above the piano
  {id: 'projects', label: 'Projects', yaw: 0},               // SessionTV
  {id: 'certifications', label: 'Certifications', yaw: -115}, // the framed awards, above the desk
  {id: 'fun', label: 'Fun Clicks', yaw: 150},                // the sports wall, over the bed
];

export const OBJECTS = [
  {id: 'sessiontv', name: 'SessionTV', area: 'projects', interactive: true, open: {type: 'app', url: '/session-tv/', title: 'SessionTV'}},
];

export const getObject = id => OBJECTS.find(object => object.id === id);

// Each view, in the fixed VIEWS order, with the things in it that open.
export const quickViews = objects => VIEWS.map(view => ({...view, objects: objects.filter(object => object.area === view.id && object.interactive)}));
