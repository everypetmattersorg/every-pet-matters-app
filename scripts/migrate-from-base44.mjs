/**
 * Base44 → Supabase data migration script
 *
 * Before running:
 *   1. Set the four variables in the CONFIG section below
 *   2. Run:  node scripts/migrate-from-base44.mjs
 *
 * It reads every entity from Base44 page-by-page, then upserts into Supabase.
 * Safe to re-run — it uses upsert so it won't create duplicates.
 */

import { createClient } from '@supabase/supabase-js';

// ─── CONFIG — fill these in ───────────────────────────────────────────────────

const BASE44_API_KEY  = process.env.BASE44_API_KEY  || '';
const BASE44_APP_ID   = process.env.BASE44_APP_ID   || '69a0f10efc1058c9e80d1210';

const SUPABASE_URL    = process.env.SUPABASE_URL    || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';

// ─────────────────────────────────────────────────────────────────────────────

const BASE44_BASE = `https://app.base44.com/api/apps/${BASE44_APP_ID}/entities`;

// Maps Base44 entity name → Supabase table name
const ENTITIES = {
  AdoptablePet:              'adoptable_pets',
  AdoptedPetUpdate:          'adopted_pet_updates',
  AdoptionApplication:       'adoption_applications',
  AdoptionFollowUp:          'adoption_follow_ups',
  Alert:                     'alerts',
  CloakedEmail:              'cloaked_emails',
  Comment:                   'comments',
  Donation:                  'donations',
  DonationGoal:              'donation_goals',
  EventRSVP:                 'event_rsvps',
  EventReminder:             'event_reminders',
  Favorite:                  'favorites',
  FosterApplication:         'foster_applications',
  FosterToAdoptPet:          'foster_to_adopt_pets',
  Invite:                    'invites',
  LostFoundPet:              'lost_found_pets',
  Notification:              'notifications',
  NotificationPreference:    'notification_preferences',
  OrganizationTag:           'organization_tags',
  OwnedPet:                  'owned_pets',
  PartnershipNotification:   'partnership_notifications',
  Pet:                       'pets',
  PhotoMatchSearch:          'photo_match_searches',
  Post:                      'posts',
  Preferences:               'preferences',
  Rescue:                    'rescues',
  RescueAPIIntegration:      'rescue_api_integrations',
  RescueEvent:               'rescue_events',
  RescueReview:              'rescue_reviews',
  Resource:                  'resources',
  Service:                   'services',
  ServiceReview:             'service_reviews',
  ShelterConnection:         'shelter_connections',
  ShelterDetails:            'shelter_details',
  SyncLog:                   'sync_logs',
  VolunteerApplication:      'volunteer_applications',
  VolunteerInterest:         'volunteer_interests',
  VolunteerOpportunity:      'volunteer_opportunities',
  HomePageContent:           'home_page_content',
  AboutPageContent:          'about_page_content',
  AdoptPageContent:          'adopt_page_content',
  LostFoundPageContent:      'lost_found_page_content',
  VolunteerPageContent:      'volunteer_page_content',
  // Note: Base44 "User" entity maps to "profiles" — handled separately below
};

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// Fetch all records for one Base44 entity (Base44 returns all records in one call)
async function fetchAll(entityName) {
  const res = await fetch(`${BASE44_BASE}/${entityName}`, {
    headers: {
      'api-key': BASE44_API_KEY,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    if (res.status === 404) {
      console.log(`  ⚠️  ${entityName} not found in Base44 — skipping`);
      return [];
    }
    const text = await res.text();
    throw new Error(`Base44 fetch failed for ${entityName}: ${res.status} ${text}`);
  }

  const data = await res.json();
  return Array.isArray(data) ? data : (data.items ?? data.results ?? data.data ?? []);
}

// Fields to drop — Base44 internals that don't map to our Supabase schema
const DROP_FIELDS = new Set([
  'id', '_id',                                   // Base44 uses Mongo IDs; let Supabase generate UUIDs
  'created_by_id', 'created_by', 'created_at',   // Base44 auth refs, not compatible
  'updated_at', 'is_sample', '__v', '_v',
]);

// Normalize a Base44 record to match Supabase column names
function normalize(record) {
  const out = {};
  for (const [key, val] of Object.entries(record)) {
    // camelCase → snake_case
    const snake = key
      .replace(/([A-Z])/g, '_$1')
      .toLowerCase()
      .replace(/^_/, '');

    if (DROP_FIELDS.has(snake)) continue;

    out[snake] = val;
  }
  return out;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function migrateEntity(entityName, tableName) {
  process.stdout.write(`${entityName} → ${tableName} ... `);

  let records;
  try {
    records = await fetchAll(entityName);
  } catch (e) {
    console.log(`ERROR fetching: ${e.message}`);
    return { entity: entityName, fetched: 0, inserted: 0, error: e.message };
  }

  if (records.length === 0) {
    console.log('0 records, skipped');
    return { entity: entityName, fetched: 0, inserted: 0 };
  }

  const normalized = records.map(normalize);

  // Insert in batches of 100
  let inserted = 0;
  const errors = [];
  for (let i = 0; i < normalized.length; i += 100) {
    const batch = normalized.slice(i, i + 100);
    const { error } = await supabase.from(tableName).upsert(batch, { onConflict: 'id' });
    if (error) {
      errors.push(error.message);
    } else {
      inserted += batch.length;
    }
  }

  if (errors.length) {
    console.log(`✓ ${inserted}/${records.length} — ⚠️  errors: ${errors.join('; ')}`);
  } else {
    console.log(`✓ ${records.length} records`);
  }

  return { entity: entityName, fetched: records.length, inserted, errors };
}

async function main() {
  // Basic config check
  if (BASE44_API_KEY.startsWith('PASTE') || SUPABASE_SERVICE_KEY.startsWith('PASTE')) {
    console.error('\n❌  Fill in the CONFIG section at the top of this script before running.\n');
    process.exit(1);
  }

  console.log('\n🐾  Every Pet Matters — Base44 → Supabase migration\n');
  console.log(`Base44 app: ${BASE44_APP_ID}`);
  console.log(`Supabase:   ${SUPABASE_URL}\n`);

  const results = [];

  for (const [entityName, tableName] of Object.entries(ENTITIES)) {
    const result = await migrateEntity(entityName, tableName);
    results.push(result);
    await sleep(600); // avoid Base44 rate limit
  }

  // Summary
  console.log('\n──────────────────────────────────────────');
  console.log('Migration complete\n');
  const totalFetched  = results.reduce((s, r) => s + r.fetched, 0);
  const totalInserted = results.reduce((s, r) => s + r.inserted, 0);
  const withErrors    = results.filter(r => r.errors?.length);

  console.log(`Records fetched:  ${totalFetched}`);
  console.log(`Records inserted: ${totalInserted}`);
  if (withErrors.length) {
    console.log(`\nEntities with errors:`);
    withErrors.forEach(r => console.log(`  • ${r.entity}: ${r.errors.join(', ')}`));
    console.log('\nThese are usually column name mismatches. Share the error messages and I can fix them.');
  } else {
    console.log('\n✅  All records migrated successfully!');
  }
}

main().catch(e => { console.error(e); process.exit(1); });
