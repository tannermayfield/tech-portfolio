// The window's glass: one clear pane in the frame, no bars across it. Almost nothing straight on (a hint of cool tint);
// a faint sheen as you look along it, the way real glass picks up the room at a glancing angle. The sheen follows
// the room's light, so it is a little brighter by day and nearly gone at night.
import {DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3} from 'three';
import {toThree} from './zoom.js';

// the opening in the left wall (build_room.py LEFT_WINDOW), inside its 6 cm frame, halfway through the wall
const A0 = -0.35, A1 = 1.75, Z0 = 0.85, Z1 = 2.25, FRAME = 0.06, X = -3.66;

export function createGlass() {
  const a0 = A0 + FRAME, a1 = A1 - FRAME, z0 = Z0 + FRAME, z1 = Z1 - FRAME;
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: {uLight: {value: new Vector3(1, 1, 1)}},
    vertexShader: /* glsl */`varying vec3 vN, vView;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vView = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform vec3 uLight; varying vec3 vN, vView;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vView)));
        float sheen = pow(1. - facing, 5.);                                  // Schlick's falloff: only at a glancing angle
        float alpha = .018 + .16 * sheen;
        gl_FragColor = vec4(mix(vec3(.80, .90, .92), vec3(1.), sheen) * (.25 + .75 * uLight), alpha);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(a1 - a0, z1 - z0), material);
  mesh.name = 'WindowGlass';
  mesh.position.copy(toThree([X, (a0 + a1) / 2, (z0 + z1) / 2]));
  mesh.rotation.y = Math.PI / 2;                                             // facing into the room (+x)
  mesh.renderOrder = 2;                                                      // over the sea and sky behind it
  mesh.raycast = () => {};                                                   // never in the way of a click
  return {
    mesh,
    // the room's ambient light (scene.js setTime), 0..1 per channel
    setLight: ambient => material.uniforms.uLight.value.set(Math.min(1, ambient.r), Math.min(1, ambient.g), Math.min(1, ambient.b)),
  };
}
