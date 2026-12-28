import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildNationalEducationIntelligence,
  detectLearningGapsFromMarks,
  gradeObjectiveAnswers,
  isDistributionAllowed,
} from '../server/src/routes/smartEducationV12.ts';
import {
  classifyDiscussionHeuristic,
  extractMeetingIntelligenceHeuristic,
  extractUncertainWords,
} from '../server/src/routes/smartRadarV13.ts';
import type { PersistedDatabase } from '../server/src/db.ts';
import type { EduQuestionItem } from '../src/types/smartEducationV12.ts';

test('Migration 007 defines all Education X v12, QA Registry v12.1, and Smart Radar X v13 tables', () => {
  const sql = fs.readFileSync(
    path.resolve('backend/migrations/007_smart_education_v12_and_radar_v13.sql'),
    'utf8',
  );
  const expected = [
    'education_profiles',
    'school_branches',
    'education_levels',
    'curriculum_versions',
    'curriculum_units',
    'curriculum_chapters',
    'teacher_profiles',
    'student_subjects',
    'learning_materials',
    'digital_library_items',
    'lesson_plans',
    'edu_assignments',
    'assignment_submissions',
    'question_banks',
    'edu_examination_sessions',
    'examination_questions',
    'student_exam_attempts',
    'parent_student_relationships',
    'edu_support_requests',
    'edu_opportunities',
    'learning_progress',
    'offline_sync_records',
    'education_audit_logs',
    'feature_registry_entries',
    'smart_radar_sessions',
    'smart_radar_audit_logs',
  ];
  for (const tbl of expected) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl} in migration 007`);
  }
});

test('Copyright distribution gate blocks restricted copyrighted textbooks', () => {
  assert.equal(isDistributionAllowed('open_license'), true);
  assert.equal(isDistributionAllowed('institution_owned'), true);
  assert.equal(isDistributionAllowed('authorized_copy'), true);
  assert.equal(isDistributionAllowed('restricted_do_not_distribute'), false);
});

test('Exam auto-grader scores MCQ and True/False while holding subjective points separate', () => {
  const questions: EduQuestionItem[] = [
    {
      id: 'q1',
      gradeLabel: 'Grade 9',
      subjectName: 'Math',
      unitOrTopic: 'Algebra',
      questionType: 'mcq',
      prompt: '2+2?',
      options: ['3', '4'],
      answerKey: '4',
      explanation: '',
      points: 2,
      difficulty: 'easy',
      languageCode: 'en',
      aiGenerated: false,
      approvedByTeacher: true,
      createdByAccountId: 't1',
      createdAt: '',
    },
    {
      id: 'q2',
      gradeLabel: 'Grade 9',
      subjectName: 'Math',
      unitOrTopic: 'Logic',
      questionType: 'true_false',
      prompt: 'Pi > 3',
      options: ['True', 'False'],
      answerKey: 'true',
      explanation: '',
      points: 1,
      difficulty: 'easy',
      languageCode: 'en',
      aiGenerated: false,
      approvedByTeacher: true,
      createdByAccountId: 't1',
      createdAt: '',
    },
    {
      id: 'q3',
      gradeLabel: 'Grade 9',
      subjectName: 'Math',
      unitOrTopic: 'Proof',
      questionType: 'essay',
      prompt: 'Explain proof.',
      answerKey: 'rubric',
      explanation: '',
      points: 5,
      difficulty: 'hard',
      languageCode: 'en',
      aiGenerated: false,
      approvedByTeacher: true,
      createdByAccountId: 't1',
      createdAt: '',
    },
  ];
  const res = gradeObjectiveAnswers(questions, { q1: '4', q2: 'TRUE', q3: 'My essay' });
  assert.equal(res.objectiveScore, 3);
  assert.equal(res.objectiveMax, 3);
  assert.equal(res.subjectiveMax, 5);
  assert.equal(res.hasSubjective, true);
});

test('Learning gap detector and National Education Intelligence stay anonymized and honest', () => {
  const gaps = detectLearningGapsFromMarks([
    { subjectName: 'Physics', score: 42, maxScore: 100 },
    { subjectName: 'Physics', score: 50, maxScore: 100 },
    { subjectName: 'History', score: 88, maxScore: 100 },
  ]);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].subjectName, 'Physics');
  assert.equal(gaps[0].averagePct, 46);

  const emptyIntel = buildNationalEducationIntelligence({} as PersistedDatabase);
  assert.equal(emptyIntel.totals.registeredSchools, 0);
  assert.equal(emptyIntel.totals.enrolledStudents, 0);
  assert.ok(emptyIntel.privacyNotice.toLowerCase().includes('anonymized'));
  assert.ok(emptyIntel.featureRegistrySummary.blockedExternal >= 3);
});

test('Smart Radar X classifier, uncertainty marker, and meeting intelligence never invent facts', () => {
  assert.equal(classifyDiscussionHeuristic('Barnoota fi qormaata barattootaa'), 'education');
  assert.equal(classifyDiscussionHeuristic('Bus fare overcharge complaint on Bole road'), 'transport');
  assert.equal(classifyDiscussionHeuristic('Consumer complaint about refund'), 'consumer_complaints');
  assert.equal(classifyDiscussionHeuristic('Harvest and crop storage advice'), 'agriculture');

  const sample = [
    'We reviewed the school curriculum [uncertain: timetable] update.',
    'Should we extend library hours on Saturday?',
    'Decision: Keep Saturday study hall open until 4pm.',
    'Action: Share updated schedule | owner: Registrar | due: 2027-02-01',
    'Action: Check internet router status',
  ].join('\n');

  const uncertain = extractUncertainWords(sample);
  assert.deepEqual(uncertain, ['timetable']);

  const intel = extractMeetingIntelligenceHeuristic(sample, 'Library Planning');
  assert.equal(intel.title, 'Library Planning');
  assert.equal(intel.questionsRaised.length, 1);
  assert.deepEqual(intel.decisionsRecorded, ['Keep Saturday study hall open until 4pm.']);
  assert.equal(intel.actionItems.length, 2);
  assert.equal(intel.actionItems[0].ownerExplicit, 'Registrar');
  assert.equal(intel.actionItems[0].dueDateExplicit, '2027-02-01');
  // Must NOT invent an owner or due date when not explicitly stated
  assert.equal(intel.actionItems[1].ownerExplicit, undefined);
  assert.equal(intel.actionItems[1].dueDateExplicit, undefined);
});
