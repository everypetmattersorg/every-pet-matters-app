// Turns what an application form sent into a row that fits the database, or an error to show
import { isEmail, oneLine } from './guard.js';

const text = (v, max = 5000) => String(v ?? '').trim().slice(0, max) || null;
const short = (v, max = 200) => oneLine(v, max) || null;
const oneOf = (v, options) => (options.includes(v) ? v : null);
const rows = (v, fields) => (Array.isArray(v) ? v : []).slice(0, 20)
  .map((r) => Object.fromEntries(fields.map((f) => [f, oneLine(r?.[f])])))
  .filter((r) => Object.values(r).some(Boolean));

export function cleanApplication(type, a) {
  const base = {
    pet_id: short(a.pet_id, 100),
    pet_name: short(a.pet_name, 100),
    applicant_name: short(a.applicant_name, 100),
    applicant_email: String(a.applicant_email || '').trim(),
    applicant_phone: short(a.applicant_phone, 50),
  };
  if (!base.applicant_name) return { error: 'Please add your name.' };
  if (!isEmail(base.applicant_email)) return { error: 'Please add a valid email address.' };

  if (type === 'adopt') {
    const row = {
      ...base,
      living_situation: oneOf(a.living_situation, ['apartment', 'house', 'farm_rural']),
      address: short(a.address, 300),
      own_or_rent: oneOf(a.own_or_rent, ['own', 'rent']),
      landlord_allows_pets: a.landlord_allows_pets === true,
      other_pets: rows(a.other_pets, ['type', 'name', 'age', 'temperament']),
      children_ages: (Array.isArray(a.children_ages) ? a.children_ages : []).slice(0, 20).map((v) => oneLine(v, 20)).filter(Boolean),
      work_schedule: text(a.work_schedule),
      pet_experience: text(a.pet_experience),
      vet_references: rows(a.vet_references, ['name', 'phone']),
      personal_references: rows(a.personal_references, ['name', 'phone']),
      adoption_expectations: text(a.adoption_expectations),
      commitment: text(a.commitment),
    };
    if (!row.pet_id || !row.pet_name) return { error: 'We could not tell which pet this is for. Please open the pet again.' };
    if (!row.applicant_phone || !row.address) return { error: 'Please add your phone number and address.' };
    return { row };
  }

  const weeks = Number(a.max_duration_weeks);
  const row = {
    ...base,
    home_type: oneOf(a.home_type, ['house', 'apartment', 'condo', 'other']),
    has_yard: a.has_yard === true,
    has_other_pets: a.has_other_pets === true,
    other_pets_description: text(a.other_pets_description),
    has_children: a.has_children === true,
    children_ages: short(a.children_ages),
    experience_level: oneOf(a.experience_level, ['none', 'some', 'experienced']),
    can_foster_special_needs: a.can_foster_special_needs === true,
    preferred_pet_types: (Array.isArray(a.preferred_pet_types) ? a.preferred_pet_types : []).slice(0, 20).map((v) => oneLine(v, 50)),
    availability_start: /^\d{4}-\d{2}-\d{2}$/.test(a.availability_start) && !Number.isNaN(Date.parse(a.availability_start)) ? a.availability_start : null,
    max_duration_weeks: a.max_duration_weeks && weeks > 0 && weeks <= 520 ? weeks : null,
    motivation: text(a.motivation),
  };
  if (!row.motivation) return { error: 'Please tell the rescue why you want to foster.' };
  return { row };
}
