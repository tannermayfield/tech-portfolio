import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLeaderboard, cleanInitials, validInitials, formatScore, qualifies, beats} from '../src/leaderboard.js';

const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)}; };
const reply = (status, body) => ({ok: status < 300, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body))});
const config = {url: 'https://example.supabase.co', key: 'sb_publishable_test'};

test('initials: three letters, upper case, nothing rude', () => {
  assert.equal(cleanInitials(' t.j-m9x'), 'TJM');
  assert.ok(validInitials('TJM'));
  assert.equal(validInitials('TJ'), false);
  assert.equal(validInitials('ASS'), false);
});

test('scores read like an arcade’s: baskets, or a stopwatch', () => {
  assert.equal(formatScore('timed', 1), '1 basket');
  assert.equal(formatScore('moving', 23), '23 baskets');
  assert.equal(formatScore('world', 48250), '48.3 s');
  assert.equal(formatScore('world', 125400), '2:05.4');
  assert.ok(beats('timed', 20, 12) && beats('world', 40000, 50000));
});

test('a score makes the board if there is room, or it beats the last place', () => {
  const ten = Array.from({length: 10}, (_, i) => ({rank: i + 1, initials: 'AAA', value: 30 - i}));
  assert.ok(qualifies('timed', 22, ten));
  assert.equal(qualifies('timed', 21, ten), false, 'a tie with last place does not push them off');
  assert.ok(qualifies('timed', 1, ten.slice(0, 4)));
  assert.equal(qualifies('timed', 0, []), false, 'no baskets, no place');
  assert.ok(qualifies('world', 30000, ten.map(e => ({...e, value: 40000 + e.rank}))));
});

test('the shared board: read and written through the two database functions, with the public key', async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({url, init, body: JSON.parse(init.body)});
    return url.endsWith('hoop_leaderboard') ? reply(200, [{rank: 1, initials: 'ABC', value: 20}]) : reply(200, 3);
  };
  const board = createLeaderboard({fetch, storage: memory(), config});
  assert.deepEqual(await board.top('timed'), {entries: [{rank: 1, initials: 'ABC', value: 20}], shared: true});
  assert.deepEqual(await board.submit('timed', 'TJM', 14), {rank: 3, shared: true});
  assert.deepEqual(calls.map(c => c.url), ['https://example.supabase.co/rest/v1/rpc/hoop_leaderboard', 'https://example.supabase.co/rest/v1/rpc/submit_hoop_score']);
  assert.equal(calls[0].init.headers.apikey, 'sb_publishable_test');
  assert.deepEqual(calls[1].body, {p_mode: 'timed', p_initials: 'TJM', p_value: 14});
});

test('offline, or before the database is set up, the board is this device’s own', async () => {
  const storage = memory(), fetch = async () => reply(404, {message: 'Could not find the function'});
  let clock = 0;
  const board = createLeaderboard({fetch, storage, config, now: () => ++clock});
  assert.deepEqual(await board.top('world'), {entries: [], shared: false});
  assert.deepEqual(await board.submit('world', 'AAA', 50000), {rank: 1, shared: false});
  assert.deepEqual(await board.submit('world', 'BBB', 40000), {rank: 1, shared: false});
  assert.deepEqual(await board.submit('world', 'CCC', 40000), {rank: 2, shared: false}, 'a tie goes to whoever got there first');
  const {entries} = await board.top('world');
  assert.deepEqual(entries.map(e => `${e.rank}${e.initials}`), ['1BBB', '2CCC', '3AAA']);
  const unreachable = createLeaderboard({fetch: async () => { throw new TypeError('Failed to fetch'); }, storage, config});
  assert.equal((await unreachable.top('world')).entries.length, 3, 'the device’s scores are still there');
});

test('the database turning a score away is said plainly, and bad initials never leave the page', async () => {
  let sent = 0;
  const board = createLeaderboard({fetch: async () => { sent++; return reply(400, {message: 'Too many scores just now'}); }, storage: memory(), config});
  assert.deepEqual(await board.submit('timed', 'TJM', 9), {error: 'Too many scores just now; try again in a minute.'});
  assert.deepEqual(await board.submit('timed', 'T1', 9), {error: 'Pick three other letters.'});
  assert.equal(sent, 1);
});
