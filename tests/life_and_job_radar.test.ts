import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';

test('Migration 003 defines all 16 Job Radar X tables and Life Engine tables', () => {
  const sql = fs.readFileSync(path.resolve(process.cwd(), 'backend/migrations/003_life_engine_and_job_radar.sql'), 'utf8');
  const required = [
    'job_sources', 'job_listings', 'employers', 'employer_verifications', 'job_categories',
    'job_requirements', 'applicant_profiles', 'applicant_skills', 'saved_jobs', 'job_matches',
    'job_applications', 'application_events', 'job_alerts', 'job_reports', 'synchronization_logs',
    'recruitment_interviews', 'life_roadmaps', 'course_enrollments', 'financial_ledger_entries',
    'community_cooperatives', 'mentor_profiles', 'business_document_drafts',
  ];
  for (const t of required) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${t}`), `Missing table ${t}`);
  }
});

test('Skill-to-Income Academy contains all 16 tracks and 11 starter steps', async () => {
  const { SKILL_TO_INCOME_TRACKS, ONE_PERSON_BUSINESS_STARTER_STEPS, buildDefault90DayPlan } = await import('../src/data/skillAcademyCatalog.ts');
  assert.equal(SKILL_TO_INCOME_TRACKS.length, 16);
  assert.equal(ONE_PERSON_BUSINESS_STARTER_STEPS.length, 11);
  assert.equal(buildDefault90DayPlan('Goal', 'Skill').length, 6);
});

test('Job Radar X enforces SSRF protection and honest verification labels', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'server/src/routes/jobRadarAndLife.ts'), 'utf8');
  assert.ok(src.includes("parsed.protocol !== 'https:'"));
  assert.ok(src.includes("verificationLevel: 'source_not_verified'"));
  assert.ok(src.includes("verificationStatus: 'pending_review'"));
  assert.ok(src.includes("legalLabel: 'TEMPLATE_DRAFT'"));
  assert.ok(src.includes('detectScamSignals'));
});
