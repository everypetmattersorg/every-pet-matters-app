import test from 'node:test';
import assert from 'node:assert/strict';
import { toRecord, parseAge, currentStay, buildDetail, urgency } from '../api/_lib/pacc.js';
import { buildPrompt } from '../api/_lib/summary.js';

const animal = { animalId: 'A881349', animalName: 'BEAR AKA DUNCAN*', animalType: 'DOG', animalBreed: 'LABRADOR RETR\\MIX', animalColor: 'BLACK\\WHITE', sex: 'N', ageNow: '1Y 10M' };
test('maps a portal animal', () => {
  const r = toRecord(animal, { extra3: 'EASY PLACE' });
  assert.equal(r.name, 'BEAR AKA DUNCAN');
  assert.equal(r.breed, 'LABRADOR RETR/MIX');
  assert.equal(r.gender, 'male');
  assert.equal(r.shelter_level, 'rescue spotlight');
  assert.deepEqual([r.age_years, r.age_months], [1, 10]);
  assert.equal(toRecord({ ...animal, animalType: 'GUINEA PIG', sex: 'U' }).pet_type, 'other');
});
test('urgent means medical support or a bite history', () => {
  assert.deepEqual(urgency('medical support', false), { is_urgent: true, urgency_reason: 'Medical support' });
  assert.deepEqual(urgency('behavior support', true), { is_urgent: true, urgency_reason: 'Bite history' });
  assert.deepEqual(urgency('behavior support', null), { is_urgent: false, urgency_reason: null });
});
test('ages', () => {
  assert.deepEqual(parseAge('8M'), { age_years: 0, age_months: 8 });
  assert.deepEqual(parseAge(''), { age_years: null, age_months: null });
});
test('uses the latest stay', () => {
  const ks = [{ animalId: 'A1', intakeDate: '2025-09-01', outcomeDate: '2025-10-01' }, { animalId: 'A1', intakeDate: '2026-12-15', outcomeDate: null }];
  assert.equal(currentStay('A1', ks).outcomeDate, null);
});
test('bites come from the record, and cats are called cats', () => {
  const bite = { biteDate: '2026-01-11T18:00:00', biteLocation: 'R HAND', biteSeverity: '2MINOR', biteCircumstance: 'UNPROVOKED' };
  const d = buildDetail({ pet_type: 'cat', gender: 'female' }, [{ memoDate: '2026-12-01', memoType: 'BEHAVIOR', memoText: 'shy' }], [], [bite]);
  assert.equal(d.facts.bite_history, '2026-01-11: r hand, minor, unprovoked');
  assert.match(buildPrompt('X', d, 'g'), /notes about a cat for/);
  assert.equal(buildDetail({ pet_type: 'dog' }, [], [], []).facts.bite_history, 'No recorded bites');
});
