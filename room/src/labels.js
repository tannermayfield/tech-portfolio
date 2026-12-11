// The server rack's words, drawn live rather than baked: a baked texture blurs small letters, so the rack's drawer
// cards and its two brass title plates get crisp text of their own, from a canvas at several pixels per millimetre,
// laid just in front of the card or plate it belongs to (blender/furnish.py builds those, without words).
import {CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace} from 'three';
import {toThree} from './zoom.js';

// Blender coordinates of each card's or plate's face (the rack faces -x), its size in metres, and its words
const CARD = {x: 2.9595, y: 1.985, w: 0.25, h: 0.058};
const PLATE = {x: 2.9555, y: 1.96, w: 0.48, h: 0.06};
export const RACK_LABELS = [
  {...PLATE, z: 1.855, text: 'DATA PIPELINES', plate: true},
  {...CARD, z: 1.745, text: 'AIRLINE PIPELINE'},
  {...PLATE, z: 1.195, text: 'PROJECT DATABASES', plate: true},
  {...CARD, z: 1.09, text: 'SESSIONTV'},
  {...CARD, z: 0.955, text: 'BRAVOS'},
  {...CARD, z: 0.82, text: 'POLYBOT'},
];

const PX_PER_M = 4400;                                   // about 4 px a millimetre: sharp even in the rack's close-up

function texture({w, h, text, plate}, anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * PX_PER_M); canvas.height = Math.round(h * PX_PER_M);
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  let size = H * (plate ? 0.56 : 0.54);
  const font = () => `${plate ? 700 : 800} ${size}px "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  ctx.font = font();
  ctx.letterSpacing = `${size * (plate ? 0.16 : 0.1)}px`;
  while (ctx.measureText(text).width > W * 0.88) { size *= 0.95; ctx.font = font(); ctx.letterSpacing = `${size * (plate ? 0.16 : 0.1)}px`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (plate) {                                           // engraved: a light edge under dark letters
    ctx.fillStyle = 'rgba(255, 238, 200, .45)'; ctx.fillText(text, W / 2, H / 2 + size * 0.05);
    ctx.fillStyle = '#2a1f12'; ctx.fillText(text, W / 2, H / 2);
  } else {
    ctx.fillStyle = '#16130f'; ctx.fillText(text, W / 2, H / 2 + size * 0.03);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace; map.anisotropy = anisotropy;
  return map;
}

export function createLabels({anisotropy = 8} = {}) {
  const meshes = RACK_LABELS.map(label => {
    const material = new MeshBasicMaterial({map: texture(label, anisotropy), transparent: true, depthWrite: false, toneMapped: false});
    const mesh = new Mesh(new PlaneGeometry(label.w, label.h), material);
    mesh.name = `RackLabel_${label.text}`;
    mesh.position.copy(toThree([label.x, label.y, label.z]));
    mesh.rotation.y = -Math.PI / 2;                       // facing -x, out of the rack
    mesh.raycast = () => {};
    return mesh;
  });
  const tint = new Color();
  return {
    meshes,
    // dark ink stays dark; at night the light edge of the engraving dims with the room
    setLight: ambient => { tint.setRGB(Math.min(1, ambient.r), Math.min(1, ambient.g), Math.min(1, ambient.b)); for (const mesh of meshes) mesh.material.color.copy(tint); },
  };
}
