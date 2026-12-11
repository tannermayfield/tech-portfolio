import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LANGUAGES, countryName, getLanguage, languageOf, search} from '../src/languages.js';
import {countryAt, lonLatAt, prepare} from '../src/countries.js';
import {feature} from 'topojson-client';

const atlas = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url)));
const countries = prepare(feature(atlas, atlas.objects.countries).features);

test('every country people live in has a language to learn', () => {
  const missing = countries.map(c => c.name).filter(name => !languageOf(name) && !['Antarctica', 'Siachen Glacier'].includes(name));
  assert.deepEqual(missing, []);
  assert.equal(languageOf('Antarctica'), null);
  const named = LANGUAGES.flatMap(language => language.countries);
  assert.equal(new Set(named).size, named.length, 'a country is listed under two languages');
  for (const name of named) assert.ok(countries.some(c => c.name === name), `${name} is not a world-atlas name`);
});

test('countries read in full, and their languages are their main ones', () => {
  assert.equal(countryName('United States of America'), 'United States');
  assert.equal(countryName('Bosnia and Herz.'), 'Bosnia and Herzegovina');
  assert.equal(countryName('France'), 'France');
  assert.equal(languageOf('Mexico').name, 'Spanish');
  assert.equal(languageOf('Brazil').name, 'Portuguese');
  assert.equal(languageOf('Japan').own, '日本語');
  assert.equal(getLanguage('Spanish').countries[0], 'Spain');               // where the globe turns for Spanish
});

test('typing finds languages first, then countries, by the start of a word, without accents', () => {
  assert.deepEqual(search('spa').map(c => c.kind === 'language' ? c.language.name : c.country), ['Spanish', 'Spain']);
  const fr = search('fr');
  assert.equal(fr[0].kind, 'language'); assert.equal(fr[0].language.name, 'French');
  assert.ok(fr.some(c => c.kind === 'country' && c.country === 'France'));
  assert.equal(search('espanol')[0].language.name, 'Spanish');               // its own name, typed without the tilde
  assert.equal(search('usa')[0].country, 'United States of America');
  assert.equal(search('korea')[0].language.name, 'Korean');
  assert.equal(search('zzz').length, 0);
  assert.equal(search('').length, LANGUAGES.length);                         // an empty box lists every language
});

test('a point on the globe is in the country drawn there', () => {
  const at = (lon, lat) => countryAt(countries, lon, lat)?.name ?? null;
  assert.equal(at(2.35, 48.86), 'France');                                   // Paris
  assert.equal(at(-99.13, 19.43), 'Mexico');                                 // Mexico City
  assert.equal(at(139.69, 35.69), 'Japan');                                  // Tokyo
  assert.equal(at(-111.65, 40.23), 'United States of America');             // Provo
  assert.equal(at(-30, 30), null);                                           // the Atlantic
  assert.equal(at(12.45, 43.94), 'San Marino');                              // inside Italy's hole
  assert.deepEqual(lonLatAt([0.5, 0.5]), {lon: 0, lat: 0});
  assert.deepEqual(lonLatAt([0, 0]), {lon: -180, lat: 90});
});
