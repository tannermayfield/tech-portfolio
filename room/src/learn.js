// The globe's close-up: pick a language to learn, from a list you can type into, or by clicking (or typing) a
// country on the globe. The chosen country turns to the front and lights up, and "Start learning …" appears at the
// bottom right. Starting does nothing yet; it will hand over to PolyBot.
import {countryAt, drawMap, loadCountries, lonLatAt} from './countries.js';
import {countryName, getLanguage, languageOf, search} from './languages.js';

const $ = id => document.getElementById(id);

export function createLearn(room) {
  const panel = $('learn'), input = $('learn-input'), list = $('learn-list'), toggle = $('learn-toggle'), start = $('learn-start'), tip = $('learn-tip');
  let countries = null, canvas = null, ctx = null, base = null, chosen = null, hovered = null, language = null, options = [], active = -1, open = false;
  let spinTo = () => {};
  const ready = (async () => {
    [countries, base] = await Promise.all([loadCountries(), room.globe.mapImage()]);
    canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = 1024; ctx = canvas.getContext('2d');
    redraw();
  })().catch(() => null);

  function redraw() {
    if (!ctx) return;
    drawMap(ctx, base, countries, {chosen, hovered});
    room.globe.setMap(canvas);
  }

  // what the box says, and the button under the globe
  function choose(next) {
    language = next.language;
    if (next.kind === 'country') {
      chosen = countries?.find(c => c.name === next.country) ?? null;
      input.value = `${countryName(next.country)} — ${language.name}`;
    } else {
      chosen = countries?.find(c => c.name === language.countries[0]) ?? null;
      input.value = language.name;
    }
    if (chosen?.centre) spinTo(room.globe.angleToFace(chosen.centre.lon, chosen.centre.lat));
    start.hidden = false;
    start.querySelector('span').textContent = `Start learning ${language.name}`;
    redraw(); close();
  }

  // the list under the box: languages, then countries, filtered by what is typed
  function fill() {
    options = search(input.value === language?.name ? '' : input.value);
    list.replaceChildren();
    let heading = null;
    options.forEach((option, i) => {
      if (option.kind !== heading) {
        heading = option.kind;
        const h = document.createElement('li'); h.className = 'learn-group'; h.setAttribute('role', 'presentation');
        h.textContent = heading === 'language' ? 'Languages' : 'Countries'; list.append(h);
      }
      const li = document.createElement('li');
      li.id = `learn-option-${i}`; li.setAttribute('role', 'option'); li.className = 'learn-option';
      const main = document.createElement('span'), side = document.createElement('span'); side.className = 'learn-side';
      main.textContent = option.kind === 'language' ? option.language.name : countryName(option.country);
      side.textContent = option.kind === 'language' ? (option.language.own !== option.language.name ? option.language.own : '') : option.language.name;
      li.append(main, side);
      li.addEventListener('pointerdown', event => event.preventDefault());           // keep focus in the box
      li.addEventListener('click', () => choose(option));
      list.append(li);
    });
    if (!options.length) {
      const none = document.createElement('li'); none.className = 'learn-none'; none.textContent = 'No language or country by that name'; list.append(none);
    }
    highlight(options.length ? 0 : -1);
  }
  function highlight(i) {
    active = i;
    list.querySelectorAll('.learn-option').forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    const li = i >= 0 ? $(`learn-option-${i}`) : null;
    if (li) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({block: 'nearest'}); } else input.removeAttribute('aria-activedescendant');
  }
  function show() { if (!open) { open = true; list.hidden = false; input.setAttribute('aria-expanded', 'true'); } fill(); }
  function close() { open = false; list.hidden = true; input.setAttribute('aria-expanded', 'false'); }

  input.addEventListener('input', show);
  input.addEventListener('focus', () => { input.select(); show(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();                               // not the globe's arrow keys
      if (!open) return show();
      highlight(Math.max(0, Math.min(options.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open && options[active]) choose(options[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); close();                    // Esc closes the list before it leaves the globe
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation();
  });
  toggle.addEventListener('pointerdown', event => event.preventDefault());
  toggle.addEventListener('click', () => { if (open) close(); else { input.focus(); show(); } });
  start.addEventListener('click', () => { /* PolyBot will take it from here */ });

  // the globe under the pointer: the country there, if any
  const countryUnder = (x, y) => {
    const uv = room.globe.uvAt(x, y);
    if (!uv || !countries) return null;
    const {lon, lat} = lonLatAt(uv);
    return countryAt(countries, lon, lat);
  };

  return {
    ready,
    start(spin) {
      spinTo = spin; panel.hidden = false; start.hidden = !language;
      room.globe.setMap(canvas);
    },
    stop() { panel.hidden = true; tip.hidden = true; start.hidden = true; close(); if (hovered) { hovered = null; redraw(); } },
    hover(x, y) {
      const country = x == null ? null : countryUnder(x, y);
      if (country !== hovered) { hovered = country; redraw(); }
      tip.hidden = !country;
      if (country) {
        const lang = languageOf(country.name);
        tip.textContent = lang ? `${countryName(country.name)} · ${lang.name}` : countryName(country.name);
        tip.style.left = `${x}px`; tip.style.top = `${y}px`;
      }
      return !!country;
    },
    tap(x, y) {
      const country = countryUnder(x, y), lang = country && languageOf(country.name);
      if (lang) choose({kind: 'country', country: country.name, language: lang});
      return !!country;
    },
    choose, getLanguage,
    state: () => ({language: language?.name ?? null, country: chosen?.name ?? null, hovered: hovered?.name ?? null, loaded: !!countries}),
  };
}
