import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assessBleProximitySignal,
  buildNationalSchoolOverview,
  buildWeeklyPlanDraft,
  computeMonthlyPlanVariance,
  evaluateMultiEvidenceTeacherScore,
} from '../server/src/routes/schoolIntelligenceV2.ts';
import {
  canAdvanceWorkflowStage,
  classifyProblemToAgent,
  computeV3ImpactAnalytics,
  HONEST_MODULE_STATUS_REGISTRY,
  SPECIALIZED_AI_AGENTS,
} from '../server/src/routes/esnxV3Brain.ts';
import type { PersistedDatabase } from '../server/src/db.ts';
import type { EsnxV3ProblemCase } from '../src/types/esnxV3Brain.ts';

test('Migration 009 defines all School Intelligence v2.0 and ESN-X v3.0 tables', () => {
  const sqlPath = path.resolve(process.cwd(), 'backend/migrations/009_school_intelligence_v2_and_esnx_v3.sql');
  assert.equal(fs.existsSync(sqlPath), true);
  const sql = fs.readFileSync(sqlPath, 'utf8');
  for (const tbl of [
    'classroom_beacons',
    'academic_calendars',
    'weekly_lesson_plans',
    'monthly_academic_plans',
    'annual_academic_plans',
    'supervisor_hierarchy',
    'teacher_evaluations',
    'teacher_evaluation_evidence',
    'supervisor_observations',
    'academic_feedback',
    'improvement_actions',
    'student_account_recovery_requests',
    'esnx_v3_cases',
    'esnx_v3_case_events',
    'esnx_v3_agent_tasks',
    'esnx_v3_country_configs',
    'esnx_v3_module_status_registry',
    'esnx_v3_workflow_runs',
  ]) {
    assert.ok(sql.includes(tbl), `Migration 009 missing table: ${tbl}`);
  }
});

test('Teacher evaluation rejects single-metric ranking and computes valid multi-evidence composite score', () => {
  const tooFew = evaluateMultiEvidenceTeacherScore([
    { dimension: 'lesson_planning', score: 5 },
    { dimension: 'student_progress', score: 4 },
  ]);
  assert.equal(tooFew.ok, false);
  assert.ok(tooFew.error?.includes('3 distinct'));

  const valid = evaluateMultiEvidenceTeacherScore([
    { dimension: 'lesson_planning', score: 4 },
    { dimension: 'curriculum_coverage', score: 5 },
    { dimension: 'student_engagement', score: 3 },
  ]);
  assert.equal(valid.ok, true);
  assert.equal(valid.distinctDimensions, 3);
  assert.equal(valid.compositeScore, 80);
});

test('20m BLE proximity assessment warns honestly that BLE alone cannot prove classroom presence', () => {
  const near = assessBleProximitySignal(-70, -72);
  assert.equal(near.withinTargetRange, true);
  assert.equal(near.confidence, 'signal_near');
  assert.ok(near.warning.includes('does NOT prove'));

  const missing = assessBleProximitySignal(undefined);
  assert.equal(missing.withinTargetRange, false);
  assert.equal(missing.confidence, 'unavailable');
});

test('Weekly draft marks AI-suggested flag and monthly variance computes delayed topics accurately', () => {
  const draft = buildWeeklyPlanDraft({
    gradeLabel: 'Grade 10',
    sectionLabel: 'B',
    subjectName: 'Physics',
    weekNumber: 3,
    topic: 'Newton Laws',
  });
  assert.equal(draft.aiSuggested, true);
  assert.ok(draft.learningObjectives.includes('Newton Laws'));

  const variance = computeMonthlyPlanVariance(10, 7);
  assert.equal(variance.delayed, 3);
  assert.equal(variance.completionPct, 70);
});

test('National school overview exposes anonymized aggregates without PII', () => {
  const overview = buildNationalSchoolOverview({} as PersistedDatabase);
  assert.equal(overview.integrationStatus.bleClassroomBeacons, 'awaiting_hardware_api');
  assert.ok(overview.privacyPolicy.some((p) => p.includes('Student ID number alone')));
});

test('ESN-X v3 Brain has 10 specialized agents and honest operational status labels', () => {
  assert.equal(SPECIALIZED_AI_AGENTS.length, 10);
  assert.ok(SPECIALIZED_AI_AGENTS.every((a) => a.requiresHumanApproval === true));
  const allowedStatuses = new Set([
    'IMPLEMENTED',
    'TESTING',
    'VERIFIED',
    'BLOCKED BY EXTERNAL DEPENDENCY',
    'NOT IMPLEMENTED',
  ]);
  for (const mod of HONEST_MODULE_STATUS_REGISTRY) {
    assert.ok(allowedStatuses.has(mod.operationalStatus));
  }
});

test('ESN-X v3 problem classifier routes reports and blocks ACTION without human approval', () => {
  assert.equal(classifyProblemToAgent('Minibus taxi overcharging fare on Bole road').agent, 'transport');
  assert.equal(classifyProblemToAgent('School teacher missing lesson plan').agent, 'education');
  assert.equal(classifyProblemToAgent('Fire smoke detected near gate').agent, 'community_safety');

  const blocked = canAdvanceWorkflowStage({
    currentStage: 'PROPOSE_SOLUTION',
    targetStage: 'ACTION',
    humanApproved: false,
  });
  assert.equal(blocked.allowed, false);

  const ok = canAdvanceWorkflowStage({
    currentStage: 'HUMAN_APPROVAL',
    targetStage: 'ACTION',
    humanApproved: true,
  });
  assert.equal(ok.allowed, true);
});

test('ESN-X v3 impact analytics measures persisted case metrics accurately', () => {
  const cases = [
    { workflowStage: 'CLASSIFY', appealed: false },
    { workflowStage: 'VERIFY', appealed: false },
    { workflowStage: 'CLOSE_CASE', appealed: true, userFeedbackRating: 5 },
  ] as unknown as EsnxV3ProblemCase[];
  const stats = computeV3ImpactAnalytics(cases);
  assert.equal(stats.reported, 3);
  assert.equal(stats.verified, 2);
  assert.equal(stats.resolved, 1);
  assert.equal(stats.appealed, 1);
  assert.equal(stats.avgSatisfaction, 5);
});
