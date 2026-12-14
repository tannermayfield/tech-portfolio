import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LANGUAGES, browse, countryName, getLanguage, kindsIn, kindsOf, languageOf, search} from '../src/languages.js';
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

test('each country offers its own kind of its language, and its other languages', () => {
  const names = country => kindsIn(country).map(kind => kind.name);
  assert.deepEqual(names('Chile'), ['Chilean Spanish']);
  assert.deepEqual(names('Brazil'), ['Brazilian Portuguese']);
  assert.deepEqual(names('Japan'), ['Japanese']);                            // the only country of its language
  assert.equal(names('India')[0], 'Hindi'); assert.ok(names('India').includes('Indian English'));
  assert.deepEqual(names('Canada'), ['Canadian English', 'Canadian French (Québécois)']);
  assert.deepEqual(names('Switzerland'), ['Swiss German', 'Swiss French', 'Swiss Italian', 'Romansh']);
  assert.deepEqual(names('Hawaii'), ['Hawaiian', 'Hawaiian Pidgin', 'American English']);
  assert.equal(names('United Kingdom')[0], 'British English');
  assert.equal(names('Spain')[0], 'Castilian Spanish');
  assert.equal(names('Egypt')[0], 'Egyptian Arabic');
  assert.deepEqual(kindsIn('Antarctica'), []);
  for (const kinds of countries.map(c => kindsIn(c.name))) for (const kind of kinds) assert.ok(kind.language, `${kind.name} has no language`);
});

test('a language lists its kinds around the world, one per name', () => {
  const arabic = kindsOf(getLanguage('Arabic')).map(kind => kind.name);
  assert.equal(arabic.filter(name => name === 'Gulf Arabic').length, 1);
  assert.ok(arabic.includes('Levantine Arabic'));
  const spanish = kindsOf(getLanguage('Spanish'));
  assert.equal(spanish[0].name, 'Castilian Spanish'); assert.equal(spanish[0].country, 'Spain');
  assert.ok(spanish.some(kind => kind.name === 'Mexican Spanish' && kind.country === 'Mexico'));
  assert.ok(spanish.some(kind => kind.name === 'U.S. Spanish'));             // spoken there, though not the main language
  assert.ok(kindsOf(getLanguage('Tamil')).some(kind => kind.country === 'India'));
});

test('a kind is found by its own word, not by its language\'s', () => {
  assert.deepEqual(search('chilean').map(c => c.kind === 'variant' ? c.variant.name : c.country), ['Chilean Spanish']);
  assert.ok(search('indian').some(c => c.kind === 'variant' && c.variant.name === 'Indian English'));
  assert.ok(!search('spa').some(c => c.kind === 'variant'));                  // "spa" is Spanish and Spain, not twenty kinds
  assert.equal(search('india')[0].country, 'India');                         // the country typed in full, before "Indian English"
  assert.equal(search('hawai')[0].language.name, 'Hawaiian');
  assert.ok(search('hawai').some(c => c.kind === 'country' && c.country === 'Hawaii'));
});

test('Hawaii is its own place, and countries across the 180th meridian are whole', () => {
  const at = (lon, lat) => countryAt(countries, lon, lat)?.name ?? null;
  assert.equal(at(-157.86, 21.31), 'Hawaii');                               // Honolulu
  assert.equal(at(-155.5, 19.6), 'Hawaii');
  assert.equal(at(-100, 60), 'Canada');                                      // Russia used to reach across to here
  assert.equal(at(-175, 66), 'Russia');                                      // Chukotka, west of the meridian's far side
  assert.equal(at(178, -17.8), 'Fiji');
  assert.equal(at(0, -80), 'Antarctica');
  assert.equal(at(0, -50), null);
  const russia = countries.find(c => c.name === 'Russia');
  assert.ok(russia.centre.lon > 60 && russia.centre.lon < 130, 'the globe turns to the middle of Russia');
});

test('the open, empty list browses every language, or at the switch every country, alphabetically', () => {
  const languages = browse('language');
  assert.equal(languages.length, LANGUAGES.length);
  assert.ok(languages.every(choice => choice.kind === 'language'));
  const names = languages.map(choice => choice.language.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  const countries = browse('country', ['Canada', 'Brazil', 'Antarctica', 'Japan']);
  assert.deepEqual(countries.map(choice => choice.country), ['Brazil', 'Canada', 'Japan']);   // only places with a language
  assert.equal(countries[1].language.name, 'English');
});
