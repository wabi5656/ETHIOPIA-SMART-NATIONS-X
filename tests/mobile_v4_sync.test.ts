import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySyncOutcome,
  computeRetryDelayMs,
  enqueueIdempotentOperation,
  isSafeOfflineSummary,
  type MobileSyncQueueItem,
} from '../src/utils/mobileSyncEngine.ts';

test('computeRetryDelayMs applies exponential backoff capped safely for slow 2G/3G networks', () => {
  assert.equal(computeRetryDelayMs(1), 2_000);
  assert.equal(computeRetryDelayMs(2), 4_000);
  assert.equal(computeRetryDelayMs(3), 8_000);
  assert.equal(computeRetryDelayMs(20), 300_000);
});

test('enqueueIdempotentOperation prevents duplicates and redacts secrets from local summaries', () => {
  const first = enqueueIdempotentOperation([], {
    idempotencyKey: 'op-001',
    endpoint: '/api/qr-attendance/sessions/s1/checkin',
    method: 'POST',
    payloadSummary: 'Attendance check-in',
    maxAttempts: 5,
  });
  assert.equal(first.added, true);
  assert.equal(first.queue.length, 1);

  const dup = enqueueIdempotentOperation(first.queue, {
    idempotencyKey: 'op-001',
    endpoint: '/api/qr-attendance/sessions/s1/checkin',
    method: 'POST',
    payloadSummary: 'Duplicate attempt',
    maxAttempts: 5,
  });
  assert.equal(dup.added, false);
  assert.equal(dup.queue.length, 1);

  assert.equal(isSafeOfflineSummary('password=12345'), false);
  assert.equal(isSafeOfflineSummary('Bearer abcdef123456'), false);
  const redacted = enqueueIdempotentOperation(dup.queue, {
    idempotencyKey: 'op-002',
    endpoint: '/api/test',
    method: 'POST',
    payloadSummary: 'password=supersecret',
    maxAttempts: 3,
  });
  assert.equal(redacted.queue[0].payloadSummary, '[redacted-sensitive-summary]');
});

test('applySyncOutcome never marks an operation synchronized without server confirmation', () => {
  const base: MobileSyncQueueItem = {
    idempotencyKey: 'op-100',
    endpoint: '/api/esnx-v3/cases',
    method: 'POST',
    payloadSummary: 'Submit case',
    status: 'pending',
    attempts: 0,
    maxAttempts: 2,
    nextRetryAtMs: 0,
    createdAt: new Date().toISOString(),
  };

  const retry = applySyncOutcome(base, { serverConfirmed: false, error: 'Timeout', nowMs: 1_000 });
  assert.equal(retry.status, 'pending');
  assert.equal(retry.confirmedAt, undefined);
  assert.equal(retry.attempts, 1);
  assert.equal(retry.nextRetryAtMs, 3_000);

  const failed = applySyncOutcome(retry, { serverConfirmed: false, error: 'Still offline', nowMs: 5_000 });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.confirmedAt, undefined);

  const needsAction = applySyncOutcome(base, { serverConfirmed: false, requiresUserAction: true, error: 'Auth expired' });
  assert.equal(needsAction.status, 'requires_action');

  const ok = applySyncOutcome(base, { serverConfirmed: true, nowMs: 9_000 });
  assert.equal(ok.status, 'synchronized');
  assert.ok(ok.confirmedAt);
});
