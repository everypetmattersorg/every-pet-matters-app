import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanApplication } from '../api/_lib/application.js';

const adopt = { pet_id: 'p1', pet_name: 'Leo', applicant_name: 'Pat', applicant_email: 'pat@example.com', applicant_phone: '555', address: '1 Main St', living_situation: 'house', own_or_rent: 'own' };

test('adoption: keeps answers, ignores fields the form does not own', () => {
  const { row } = cleanApplication('adopt', { ...adopt, status: 'approved', notes: 'x', created_by: 'y', other_pets: [{ type: 'dog', name: 'Bo', extra: 1 }, {}] });
  assert.equal(row.pet_name, 'Leo');
  assert.equal(row.status, undefined);
  assert.equal(row.notes, undefined);
  assert.equal(row.created_by, undefined);
  assert.deepEqual(row.other_pets, [{ type: 'dog', name: 'Bo', age: '', temperament: '' }]);
});
test('adoption: asks for missing details', () => {
  assert.match(cleanApplication('adopt', { ...adopt, applicant_email: 'nope' }).error, /email/);
  assert.match(cleanApplication('adopt', { ...adopt, address: ' ' }).error, /address/);
});
test('foster: optional questions left blank are saved as empty, not rejected', () => {
  const { row } = cleanApplication('foster', { applicant_name: 'Pat', applicant_email: 'pat@example.com', motivation: 'love dogs', home_type: '', experience_level: '', availability_start: '', max_duration_weeks: '' });
  assert.equal(row.home_type, null);
  assert.equal(row.experience_level, null);
  assert.equal(row.availability_start, null);
  assert.equal(row.max_duration_weeks, null);
});
