// Every object in the room that a visitor can point at, and the Quick Views that turn to each part
// of the room. Adding an object to the room is adding one entry here plus its named nodes in the
// Blender export.
//
// RoomObject = {id, name, area: a VIEWS id, interactive, status?, open?, box?, view?}
// `status: 'In development'` marks an object that is in the room but not clickable yet.
// open.type: 'app' flies to the TV and opens the app on it; 'zoom' flies up close and stays there until Back;
// 'game' does that and starts the hoop's shooting game; 'toggle' does its action (the radio: music on or off) and
// stays where it is. SessionTV is picked by its own meshes (object_id in the
// export); everything else by `box`, [min corner, max corner] in Blender metres (x, y, z up) round the furniture
// placed in blender/furnish.py. `view` frames it: the point to centre (`at`), the direction from there toward the
// camera (`from`), and the width and height that must fit on screen.

// yaw: degrees from facing the TV, positive to the left, as seen from the middle of the room where the
// visitor stands (blender/build_room.py Spawn; the furniture is placed in blender/furnish.py). The toolbar
// sits top left, so About Me and Fun Clicks turn a little past their subjects to keep them clear of it.
export const VIEWS = [
  {id: 'about', label: 'About Me', yaw: 50},                 // the About Me board, above the piano in the back corner
  {id: 'projects', label: 'Projects', yaw: 0},               // SessionTV
  {id: 'certifications', label: 'Certifications', yaw: -115}, // the framed awards, above the desk
  {id: 'fun', label: 'Fun Clicks', yaw: 150},                // the sports wall, over the bed
];

export const OBJECTS = [
  {id: 'sessiontv', name: 'SessionTV', area: 'projects', interactive: true, open: {type: 'app', url: '/session-tv/', title: 'SessionTV'}},
  {id: 'about-me', name: 'About Me', area: 'about', interactive: true, open: {type: 'zoom'},       // the board, the piano's top and the photo on it along the bottom
    box: [[-3.33, 2.17, 1.62], [-1.49, 2.31, 2.76]], view: {at: [-2.41, 2.2, 1.98], from: [0, -1, 0.05], w: 1.95, h: 1.62}},
  {id: 'server-rack', name: 'Server Rack', area: 'projects', interactive: true, open: {type: 'zoom'},  // straight on: the rack and all of the screen
    box: [[2.93, 1.64, 0], [3.59, 2.29, 1.97]], view: {at: [3.3, 0.94, 1.135], from: [-1, 0, 0], w: 2.68, h: 2.29, margin: 1.02}},
  {id: 'certifications', name: 'Certifications', area: 'certifications', interactive: true, open: {type: 'zoom'},
    box: [[3.44, -3.36, 1.45], [3.6, -1.2, 2.4]], view: {at: [3.6, -2.29, 1.92], from: [-1, 0, 0], w: 2.25, h: 1.0}},
  {id: 'desk', name: 'Desk', area: 'certifications', interactive: true, open: {type: 'zoom'},         // the two monitors and the photo beside them
    box: [[2.14, -3.3, 0.9], [3.5, -2.33, 1.32]], view: {at: [2.924, -2.936, 1.1], from: [-0.68, 0.68, 0.24], w: 1.72, h: 0.8}},
  {id: 'globe', name: 'Globe', area: 'certifications', interactive: true, open: {type: 'zoom', spin: true},
    box: [[2.7, -1.15, 0.5], [3.47, -0.45, 1.33]], view: {at: [3.07, -0.8, 0.93], from: [-0.96, 0.08, 0.27], w: 0.85, h: 0.85}},
  {id: 'hoop', name: 'Basketball Hoop', area: 'fun', interactive: true, open: {type: 'game'},
    box: [[-1.44, -3.4, 1.48], [-0.8, -3.13, 2.13]]},
  {id: 'radio', name: 'Radio', area: 'about', interactive: true, open: {type: 'toggle', action: 'music'},  // on the piano's lid
    box: [[-2.27, 1.86, 1.22], [-1.76, 2.28, 1.56]]},
];

export const getObject = id => OBJECTS.find(object => object.id === id);

// Each view, in the fixed VIEWS order, with the things in it that open.
export const quickViews = objects => VIEWS.map(view => ({...view, objects: objects.filter(object => object.area === view.id && object.interactive)}));
