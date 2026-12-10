// The globe's countries: their outlines (world-atlas, Natural Earth 1:50m), which one a point on the globe is in,
// and the globe's colour map redrawn with the outlines and the chosen country on it. The globe's texture is
// equirectangular: u 0..1 is longitude -180..180, v 0..1 is latitude 90..-90 (glTF's v runs down).

export const lonLatAt = ([u, v]) => ({lon: u * 360 - 180, lat: 90 - v * 180});

// Polygons as rings of [lon, lat]; the first ring of each is its outline, any others are holes.
export function prepare(features) {
  return features.map(feature => {
    const g = feature.geometry, polygons = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    let box = [180, 90, -180, -90], biggest = null, most = -1;
    for (const polygon of polygons) {
      for (const [lon, lat] of polygon[0]) box = [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)];
      const a = Math.abs(area(polygon[0]));
      if (a > most) { most = a; biggest = polygon[0]; }
    }
    return {name: feature.properties.name, polygons, box, centre: biggest ? centroid(biggest) : null};
  }).filter(country => country.polygons.length);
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

// the country at a point, or null over the sea
export function countryAt(countries, lon, lat) {
  for (const country of countries) {
    const [x0, y0, x1, y1] = country.box;
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    for (const polygon of country.polygons) {
      if (inside(polygon[0], lon, lat) && !polygon.slice(1).some(hole => inside(hole, lon, lat))) return country;
    }
  }
  return null;
}

export async function loadCountries() {
  const [{feature}, atlas] = await Promise.all([import('topojson-client'), import('world-atlas/countries-50m.json')]);
  const topology = atlas.default ?? atlas;
  return prepare(feature(topology, topology.objects.countries).features);
}

// The colour map with every country outlined, the hovered one lifted a little and the chosen one in gold.
export function drawMap(ctx, base, countries, {chosen = null, hovered = null} = {}) {
  const {width: W, height: H} = ctx.canvas;
  const at = ([lon, lat]) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
  const trace = country => {
    ctx.beginPath();
    for (const polygon of country.polygons) for (const ring of polygon) {
      ring.forEach((p, i) => { const [x, y] = at(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath();
    }
  };
  ctx.drawImage(base, 0, 0, W, H);
  for (const [country, fill] of [[hovered, 'rgba(255, 244, 214, 0.28)'], [chosen, 'rgba(232, 182, 76, 0.55)']]) {
    if (!country) continue;
    trace(country); ctx.fillStyle = fill; ctx.fill('evenodd');
  }
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(52, 38, 26, 0.75)'; ctx.lineWidth = W / 2048;
  for (const country of countries) { trace(country); ctx.stroke(); }
  if (chosen) { trace(chosen); ctx.strokeStyle = 'rgba(120, 72, 12, 0.95)'; ctx.lineWidth = W / 700; ctx.stroke(); }
}
