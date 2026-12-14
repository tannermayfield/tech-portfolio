// The globe's countries: their outlines (world-atlas, Natural Earth 1:50m), which one a point on the globe is in,
// and the globe's colour map redrawn with the outlines and the chosen country on it. The globe's texture is
// equirectangular: u 0..1 is longitude -180..180, v 0..1 is latitude 90..-90 (glTF's v runs down).
//
// Three countries cross the 180th meridian (Russia, Fiji, Antarctica). In the data a ring that crosses it jumps from
// +180 to -180 and back; drawn as it is, that jump is a line straight across the map (Russia's border running
// through Canada). So each ring is "unwrapped" — its longitudes made continuous, running past 180 where it crosses
// — and drawn once more 360 degrees over, so both halves land on the map. A ring round a pole (Antarctica) never
// comes back to its start: it is closed along the pole. The edges the data adds only to cut a shape at the 180th
// meridian or at the pole are filled but not outlined (outlined, the pole's edge was a thick line round the
// bottom of the globe).

export const lonLatAt = ([u, v]) => ({lon: u * 360 - 180, lat: 90 - v * 180});

// Hawaii is part of the United States in the atlas, but a choice of its own here (its own language).
export const HAWAII = 'Hawaii';
const inHawaii = ([x0, y0, x1, y1]) => x0 > -162 && x1 < -154 && y0 > 18 && y1 < 23;

const CUT = 179.999, POLE = 89.9;
// A ring's points, unwrapped, and for each edge (point i to i+1) whether it is a real border.
export function unwrap(ring) {
  const pts = [], real = [];
  let shift = 0;
  ring.forEach(([lon, lat], i) => {
    if (i) {
      const [plon, plat] = ring[i - 1], d = lon - plon;
      if (d > 180) shift -= 360; else if (d < -180) shift += 360;
      real.push(!(Math.abs(plon) >= CUT && Math.abs(lon) >= CUT) && !(Math.abs(plat) >= POLE && Math.abs(lat) >= POLE));
    }
    pts.push([lon + shift, lat]);
  });
  const drift = pts[pts.length - 1][0] - pts[0][0];
  if (Math.abs(drift) > 180) {                                      // round a pole: close it along the pole
    const pole = pts.reduce((s, p) => s + p[1], 0) < 0 ? -90 : 90;
    pts.push([pts[pts.length - 1][0], pole], [pts[0][0], pole], [pts[0][0], pts[0][1]]);
    real.push(false, false, false);
  }
  return {pts, real};
}

const boxOf = rings => {
  let box = [Infinity, 90, -Infinity, -90];
  for (const {pts} of rings) for (const [lon, lat] of pts) box = [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)];
  return box;
};

// Countries as {name, polygons: [[outline, ...holes]] of unwrapped rings {pts, real}, box, centre}.
export function prepare(features) {
  const out = [];
  for (const feature of features) {
    const g = feature.geometry, raw = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    let polygons = raw.flatMap(polygon => {
      const rings = polygon.map(unwrap);
      // Antarctica's outline in the atlas is a sliver along the south pole with the coast as its "hole": drop the
      // sliver and let the coast stand on its own
      const sliver = ({pts}) => Math.max(...pts.map(p => Math.abs(p[1]))) - Math.min(...pts.map(p => Math.abs(p[1]))) < .01 && Math.abs(pts[0][1]) > POLE;
      if (!sliver(rings[0])) return [rings];
      return rings.slice(1).filter(ring => !sliver(ring)).map(ring => [ring]);
    });
    if (feature.properties.name === 'United States of America') {
      const hawaii = polygons.filter(polygon => inHawaii(boxOf(polygon)));
      polygons = polygons.filter(polygon => !hawaii.includes(polygon));
      if (hawaii.length) out.push(country(HAWAII, hawaii));
    }
    if (polygons.length) out.push(country(feature.properties.name, polygons));
  }
  return out;
}

function country(name, polygons) {
  let biggest = null, most = -1;
  for (const polygon of polygons) {
    const a = Math.abs(area(polygon[0].pts));
    if (a > most) { most = a; biggest = polygon[0].pts; }
  }
  const centre = biggest ? centroid(biggest) : null;
  if (centre) centre.lon = ((centre.lon + 540) % 360) - 180;
  return {name, polygons, box: boxOf(polygons.flat()), centre};
}

function area(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}
function centroid(ring) {
  let x = 0, y = 0, a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const c = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += c; x += (ring[j][0] + ring[i][0]) * c; y += (ring[j][1] + ring[i][1]) * c;
  }
  return a ? {lon: x / (3 * a), lat: y / (3 * a)} : {lon: ring[0][0], lat: ring[0][1]};
}
function inside(ring, lon, lat) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// the country at a point, or null over the sea; an unwrapped ring may run past ±180, so the point is tried a turn over too
export function countryAt(countries, lon, lat) {
  for (const country of countries) {
    const [x0, y0, x1, y1] = country.box;
    if (lat < y0 || lat > y1) continue;
    for (const l of [lon, lon + 360, lon - 360]) {
      if (l < x0 || l > x1) continue;
      for (const polygon of country.polygons) {
        if (inside(polygon[0].pts, l, lat) && !polygon.slice(1).some(hole => inside(hole.pts, l, lat))) return country;
      }
    }
  }
  return null;
}

export async function loadCountries() {
  const [{feature}, atlas] = await Promise.all([import('topojson-client'), import('world-atlas/countries-50m.json')]);
  const topology = atlas.default ?? atlas;
  return prepare(feature(topology, topology.objects.countries).features);
}

// the turns (in degrees) a country is drawn at so all of it lands on the map
const turnsFor = ([x0, , x1]) => [0, -360, 360].filter(t => x1 + t > -180 && x0 + t < 180);

// The colour map with every country outlined, the hovered one lifted a little and the chosen one in gold.
export function drawMap(ctx, base, countries, {chosen = null, hovered = null} = {}) {
  const {width: W, height: H} = ctx.canvas;
  const at = (lon, lat) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
  const fillPath = country => {
    ctx.beginPath();
    for (const turn of turnsFor(country.box)) for (const polygon of country.polygons) for (const {pts} of polygon) {
      pts.forEach(([lon, lat], i) => { const [x, y] = at(lon + turn, lat); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath();
    }
  };
  const strokePath = country => {                                  // only the real borders, never a cut edge
    ctx.beginPath();
    for (const turn of turnsFor(country.box)) for (const polygon of country.polygons) for (const {pts, real} of polygon) {
      let pen = false;
      for (let i = 0; i < pts.length - 1; i++) {
        if (!real[i]) { pen = false; continue; }
        const [x0, y0] = at(pts[i][0] + turn, pts[i][1]), [x1, y1] = at(pts[i + 1][0] + turn, pts[i + 1][1]);
        if (!pen) ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1); pen = true;
      }
    }
  };
  ctx.drawImage(base, 0, 0, W, H);
  for (const [country, fill] of [[hovered, 'rgba(255, 244, 214, 0.28)'], [chosen, 'rgba(232, 182, 76, 0.55)']]) {
    if (!country) continue;
    fillPath(country); ctx.fillStyle = fill; ctx.fill('evenodd');
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(52, 38, 26, 0.75)'; ctx.lineWidth = W / 2048;
  for (const country of countries) { strokePath(country); ctx.stroke(); }
  if (chosen) { strokePath(chosen); ctx.strokeStyle = 'rgba(120, 72, 12, 0.95)'; ctx.lineWidth = W / 700; ctx.stroke(); }
}
