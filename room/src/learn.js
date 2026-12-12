// The globe's close-up: pick a language to learn, from a list you can type into (opened empty, it lists every language
// or, at the flick of a switch at its top, every country), or by clicking (or typing) a country on the globe. The chosen country turns to the front and lights up, and "Start learning …" appears at the
// bottom right. Where there is more than one to choose from — a country with several languages (Canada, India), or a
// language spoken many ways (Spanish) — a menu on the right lists them: "Chilean Spanish", "Indian English".
// Starting does nothing yet; it will hand over to PolyBot.
import {countryAt, drawMap, loadCountries, lonLatAt} from './countries.js';
import {browse, countryName, getLanguage, kindsIn, kindsOf, search} from './languages.js';

const $ = id => document.getElementById(id);

export function createLearn(room) {
  const panel = $('learn'), input = $('learn-input'), list = $('learn-list'), toggle = $('learn-toggle'), start = $('learn-start'), tip = $('learn-tip');
  const kindsBox = $('learn-kinds'), kindsTitle = $('learn-kinds-title'), kindsList = $('learn-kinds-list');
  let countries = null, canvas = null, ctx = null, base = null, chosen = null, hovered = null, language = null, variant = null, kinds = [];
  let options = [], active = -1, open = false, listing = 'language', showing = false;    // listing: what the empty list shows
  let spinTo = () => {};
  const ready = (async () => {
    [countries, base] = await Promise.all([loadCountries(), room.globe.mapImage()]);
    canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = 1024; ctx = canvas.getContext('2d');
    redraw();
  })().catch(() => null);

  function redraw() {
    if (!ctx) return;
    drawMap(ctx, base, countries, {chosen: showing ? chosen : null, hovered});           // back in the room, nothing lit
    room.globe.setMap(canvas);
  }

  // one kind of a language: the country it is spoken in lights up and turns to the front, and the button names it
  function pick(next) {
    variant = next; language = next.language;
    const country = countries?.find(c => c.name === next.country) ?? null;
    if (country !== chosen) {
      chosen = country;
      if (chosen?.centre) spinTo(room.globe.angleToFace(chosen.centre.lon, chosen.centre.lat));
    }
    start.hidden = false;
    start.querySelector('span').textContent = `Start learning ${next.name}`;
    kindsList.querySelectorAll('[role="option"]').forEach((li, i) => li.setAttribute('aria-selected', String(kinds[i] === next)));
    redraw();
  }
  // the menu on the right, when there is more than one to choose from
  function offer(title, choices) {
    kinds = choices.length > 1 ? choices : [];
    kindsBox.hidden = !kinds.length || panel.hidden;
    kindsTitle.textContent = title;
    const oneCountry = kinds.every(kind => kind.country === kinds[0]?.country);
    kindsList.replaceChildren(...kinds.map(kind => {
      const li = document.createElement('li'); li.setAttribute('role', 'option'); li.className = 'learn-option';
      const main = document.createElement('span'), side = document.createElement('span'); side.className = 'learn-side';
      main.textContent = kind.name;
      side.textContent = oneCountry ? (kind.language.own !== kind.name ? kind.language.own : '') : countryName(kind.country);
      li.append(main, side);
      li.addEventListener('click', () => pick(kind));
      return li;
    }));
  }
  // a choice from the list or the globe: what the box says, the menu on the right, and the first kind picked
  function choose(next) {
    if (next.kind === 'country') {
      const here = kindsIn(next.country);
      input.value = here[0].name;
      offer(`Languages in ${countryName(next.country)}`, here);
      pick(here[0]);
    } else if (next.kind === 'variant') {
      const here = kindsIn(next.variant.country);
      input.value = next.variant.name;
      if (here.length > 1) offer(`Languages in ${countryName(next.variant.country)}`, here);
      else offer(`Types of ${next.variant.language.name}`, kindsOf(next.variant.language));
      pick(kinds.find(kind => kind.name === next.variant.name && kind.country === next.variant.country) ?? next.variant);
    } else {
      const around = kindsOf(next.language);
      input.value = next.language.name;
      offer(`Types of ${next.language.name}`, around);
      pick(around[0]);
    }
    close();
  }

  // the list under the box: filtered by what is typed; with nothing typed, every language or every country, as the
  // switch at its top says
  function fill() {
    const query = input.value === language?.name || input.value === variant?.name ? '' : input.value.trim();
    options = query ? search(query) : browse(listing);
    list.replaceChildren();
    let heading = null;
    if (!query) {
      heading = listing;
      const bar = document.createElement('li'); bar.className = 'learn-switch'; bar.setAttribute('role', 'presentation');
      for (const [kind, label] of [['language', 'Languages'], ['country', 'Countries']]) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.tabIndex = -1;
        b.setAttribute('aria-pressed', String(listing === kind));
        b.addEventListener('pointerdown', event => event.preventDefault());       // keep focus in the box
        b.addEventListener('click', () => { listing = kind; fill(); list.scrollTop = 0; });
        bar.append(b);
      }
      list.append(bar);
    }
    options.forEach((option, i) => {
      if (option.kind !== heading) {
        heading = option.kind;
        const h = document.createElement('li'); h.className = 'learn-group'; h.setAttribute('role', 'presentation');
        h.textContent = {language: 'Languages', variant: 'Types', country: 'Countries'}[heading]; list.append(h);
      }
      const li = document.createElement('li');
      li.id = `learn-option-${i}`; li.setAttribute('role', 'option'); li.className = 'learn-option';
      const main = document.createElement('span'), side = document.createElement('span'); side.className = 'learn-side';
      [main.textContent, side.textContent] = {
        language: () => [option.language.name, option.language.own !== option.language.name ? option.language.own : ''],
        variant: () => [option.variant.name, countryName(option.variant.country)],
        country: () => [countryName(option.country), kindsIn(option.country)[0].name],
      }[option.kind]();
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
      spinTo = spin; panel.hidden = false; start.hidden = !variant; kindsBox.hidden = !kinds.length;
      showing = true; redraw();
    },
    stop() { panel.hidden = true; tip.hidden = true; start.hidden = true; kindsBox.hidden = true; close(); hovered = null; showing = false; redraw(); },
    hover(x, y) {
      const country = x == null ? null : countryUnder(x, y);
      if (country !== hovered) { hovered = country; redraw(); }
      tip.hidden = !country;
      if (country) {
        const here = kindsIn(country.name);
        tip.textContent = here.length ? `${countryName(country.name)} · ${here.slice(0, 2).map(kind => kind.name).join(', ')}${here.length > 2 ? '…' : ''}` : countryName(country.name);
        tip.style.left = `${x}px`; tip.style.top = `${y}px`;
      }
      return !!country;
    },
    tap(x, y) {
      const country = countryUnder(x, y);
      if (country && kindsIn(country.name).length) choose({kind: 'country', country: country.name});
      return !!country;
    },
    choose, getLanguage,
    state: () => ({language: language?.name ?? null, variant: variant?.name ?? null, kinds: kinds.map(kind => kind.name), country: chosen?.name ?? null, lit: showing && !!chosen,
      listing, box: input.value,
      hovered: hovered?.name ?? null, loaded: !!countries}),
  };
}
