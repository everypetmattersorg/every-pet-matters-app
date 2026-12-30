import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDetail } from '../api/_lib/mcacc-notes.js';
import { parseSummary, notesHash } from '../api/_lib/summary.js';

const box = (l, v) => `<div class="detailInfoBox"> <p class="mb-0"> ${l} <span class="d-block notranslate"> ${v} </span> </p> </div>`;
const html = `<body><main><img src="data:image/jpeg;base64,AAA&#x2B;">${box('Name', 'DALE')}${box('Breed', 'BROWN AM PIT BULL TER/MIX')}${box('Level', 'ORANGE')}${box('Weight', '71.0')}${box('Age', '6Y 0M')}${box('Sex', 'Neutered')}${box('Deadline Date', '1/3/2027')}
<h2>Memo</h2><p>Dog is not suitable to PUFA/foster.&#xD;&#xA;Needs outlet.</p><h2>Intake</h2><p>MET SOURCE&#x27;S OWNED DOG. NO AGGRESSION.</p><h2>Bite History</h2><p>No recorded bites</p><h4>Pull Animal Request</h4><p>Group Passcode</p></main><footer>x</footer></body>`;
const reply = (o) => JSON.stringify({ personality: 'a', with_dogs_cats_kids: 'b', home_life: 'c', safety: 'd', medical: 'e', needs: 'f',
  kids: 'unknown', dogs: 'yes', cats: 'unknown', energy: 'high', foster: 'not_allowed', special_needs: true,
  evidence: { dogs: "met source's owned dog", energy: 'very playful', foster: 'not suitable to PUFA/foster' }, ...o });

test('reads facts and all notes', () => {
  const d = parseDetail(html);
  assert.deepEqual(d.facts, { breed: 'BROWN AM PIT BULL TER/MIX', level: 'ORANGE', sex: 'Neutered', weight_lbs: 71, age_years: 6, age_months: 0, deadline: '1/3/2027', bite_history: 'No recorded bites' });
  assert.match(d.notes, /^Memo[\s\S]*SOURCE'S OWNED DOG[\s\S]*No recorded bites$/);
});
test('keeps quoted flags and drops ones the notes do not support', () => {
  const r = parseSummary(reply(), parseDetail(html));
  assert.equal(r.flags.good_with_dogs, null);
  assert.equal(r.flags.foster_status, 'not_allowed');
  assert.equal(r.flags.energy_level, null);
  assert.equal(r.flags.good_with_kids, null);
  assert.deepEqual(r.dropped, ['energy']);
});
test('never marks a dog good with kids', () => {
  const r = parseSummary(reply({ kids: 'yes', evidence: { kids: 'NO AGGRESSION', dogs: '', energy: '', foster: '' } }), parseDetail(html));
  assert.equal(r.flags.good_with_kids, null);
});
test('keeps warnings about dogs', () => {
  const r = parseSummary(reply({ dogs: 'no' }), parseDetail(html));
  assert.equal(r.flags.good_with_dogs, false);
});
test('rejects a reply with a missing section', () => {
  assert.throws(() => parseSummary(reply({ safety: '' }), parseDetail(html)), /safety/);
});
test('hash changes with the notes', () => {
  assert.notEqual(notesHash(parseDetail(html)), notesHash(parseDetail(html.replace('Needs outlet', 'Bit staff'))));
});
test('flags bites from the record or from quoted notes', () => {
  const d = parseDetail(html);
  assert.equal(parseSummary(reply(), d).flags.bite_flag, false);
  assert.equal(parseSummary(reply({ bit_someone: 'yes', evidence: { bit_someone: 'made up quote' } }), d).flags.bite_flag, false);
  assert.equal(parseSummary(reply({ bit_someone: 'yes', evidence: { bit_someone: 'Needs outlet' } }), d).flags.bite_flag, false);
  const bit = { ...d, notes: `${d.notes}\nOwner says he bit a child` };
  assert.equal(parseSummary(reply({ bit_someone: 'yes', evidence: { bit_someone: 'he bit a child' } }), bit).flags.bite_flag, true);
  assert.equal(parseSummary(reply(), { ...d, facts: { ...d.facts, bite_history: '12/13/2026 PUNCTURE' } }).flags.bite_flag, true);
});
