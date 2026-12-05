// Tests der Raum-Logik ohne Server:  node --test tests/room.test.mjs
// Geprüft wird die Anmeldung: Vorname reicht, gleicher Name → „Sind Sie das?“, „Ja“ übernimmt den Eintrag.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomLogic, cleanName } from '../src/room.js';

function makeRoom() {
  let t = 1_000_000, saved = null;
  const conns = [];
  const logic = new RoomLogic({
    load: async () => saved, save: async s => { saved = structuredClone(s); }, wipe: async () => { saved = null; },
    conns: () => conns, setMeta: (c, m) => { c.meta = m; }, now: () => t,
  });
  const conn = () => { const c = { meta: {}, ws: {}, inbox: [], send(o) { this.inbox.push(o); }, sendRaw(s) { this.inbox.push(JSON.parse(s)); }, close() {} }; conns.push(c); return c; };
  const last = (c, type) => [...c.inbox].reverse().find(m => m.t === type);
  return { logic, conn, last, msg: (c, o) => logic.message(c, JSON.stringify(o)) };
}

test('Namen werden geprüft und vereinheitlicht', () => {
  assert.equal(cleanName('lena', 'k'), 'Lena K.');
  assert.equal(cleanName('Lena', ''), 'Lena');   // Vorname reicht
  assert.equal(cleanName('L', ''), null);
  assert.equal(cleanName('', 'k'), null);
  assert.equal(cleanName('<b>', 'k'), null);
  assert.equal(cleanName('Lena', 'Kö'), null);
});

test('Vorname reicht; gleicher Name → „Sind Sie das?“, „Ja“ übernimmt den Eintrag', async () => {
  const R = makeRoom();
  const T = R.conn();
  await R.logic.open(T, { code: 'ABCDE', role: 'teacher', key: 'k'.repeat(20) });
  await R.msg(T, { t: 'quali-open', track: 0, laps: 2, reset: true });
  const handy = async (pid) => { const c = R.conn(); await R.logic.open(c, { code: 'ABCDE', role: 'player', pid }); return c; };
  const a = await handy('handyaaaa1');
  await R.msg(a, { t: 'join', first: 'Lena', initial: '', char: 1, ask: true });
  assert.equal(R.last(a, 'you').me.name, 'Lena', 'nur Vorname');
  const b = await handy('handybbbb2');
  await R.msg(b, { t: 'join', first: 'lena', initial: '', char: 2, ask: true });
  assert.equal(R.last(b, 'error').why, 'name-taken', 'gleicher Vorname → Rückfrage');
  assert.equal(R.last(b, 'error').name, 'Lena');
  await R.msg(b, { t: 'join', first: 'lena', initial: 'm', char: 2, ask: true });
  assert.equal(R.last(b, 'you').me.name, 'Lena M.', '„Nein“ + Anfangsbuchstabe → eigener Eintrag');
  const c = await handy('handycccc3');
  await R.msg(c, { t: 'join', first: 'Lena', initial: '', char: 1, ask: true, confirm: true });
  assert.equal(R.last(c, 'adopt').pid, 'handyaaaa1', '„Ja“ → Kennung des vorhandenen Eintrags');
  assert.equal(c.meta.pid, 'handyaaaa1');
  assert.equal(R.last(T, 'room').players.length, 2, 'Beamer: Lena nur einmal');
  await R.msg(c, { t: 'result', total: 5000 });
  assert.equal(R.last(T, 'room').players.find(p => p.name === 'Lena').total, 5000, 'Zeit vom neuen Handy zählt für Lena');
  const d = await handy('handydddd4');
  await R.msg(d, { t: 'join', first: 'Lena', initial: '', char: 1 });
  assert.equal(R.last(d, 'you').me.name, 'Lena 2', 'ältere Handy-Seite ohne Rückfrage: wie bisher');
});
