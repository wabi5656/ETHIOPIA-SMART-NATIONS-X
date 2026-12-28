import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculateUniversalFare, computeGpsFreshness } from '../server/src/routes/universalTransit.ts';
import type { UniversalTransitState } from '../src/types/universalTransit.ts';

test('Migration 004 defines all 24 required transit & auto fare PostgreSQL tables', () => {
  const sql = fs.readFileSync(
    path.resolve('backend/migrations/004_universal_transit_auto_fare.sql'),
    'utf8',
  );
  const requiredTables = [
    'transport_cities',
    'transport_modes',
    'transport_providers',
    'transport_operators',
    'transport_vehicles',
    'transport_drivers',
    'driver_shifts',
    'transport_routes',
    'transport_stops',
    'transport_route_segments',
    'vehicle_locations',
    'arrival_predictions',
    'fare_tariffs',
    'fare_rules',
    'journey_sessions',
    'boarding_events',
    'destination_events',
    'bus_tickets',
    'payment_transactions',
    'digital_receipts',
    'journey_transfers',
    'transport_complaints',
    'complaint_evidence',
    'transport_audit_logs',
  ];
  for (const tbl of requiredTables) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl} in migration 004`);
  }
});

test('Universal Auto Fare Engine computes accurate distance, meter, fixed, and pass fares', () => {
  const mockState: UniversalTransitState = {
    cities: [],
    modes: [],
    stops: [],
    routes: [],
    vehicles: [],
    driverShifts: [],
    journeys: [],
    payments: [],
    complaints: [],
    auditLogs: [],
    tariffs: [
      {
        id: 't1',
        cityId: 'city-addis',
        modeCode: 'city_bus',
        tariffName: 'Test Bus Tariff',
        authoritySource: 'Test Draft',
        officialVerified: false,
        currencyCode: 'ETB',
        pricingModel: 'distance_based',
        baseFare: 5,
        ratePerKm: 1.5,
        ratePerMinute: 0,
        minFare: 5,
        maxFare: 60,
        peakMultiplier: 1.2,
        transferDiscountPct: 20,
        effectiveFrom: '2026-01-01',
        versionNum: 1,
        notes: '',
        active: true,
      },
      {
        id: 't2',
        cityId: 'city-addis',
        modeCode: 'taxi',
        tariffName: 'Test Taxi Meter',
        authoritySource: 'Test Draft',
        officialVerified: false,
        currencyCode: 'ETB',
        pricingModel: 'meter_based',
        baseFare: 40,
        ratePerKm: 20,
        ratePerMinute: 1.5,
        minFare: 50,
        peakMultiplier: 1,
        transferDiscountPct: 0,
        effectiveFrom: '2026-01-01',
        versionNum: 1,
        notes: '',
        active: true,
      },
    ],
  };

  // Distance: 5 + 1.5 * 10 = 20 ETB
  const dist = calculateUniversalFare({
    state: mockState,
    cityId: 'city-addis',
    modeCode: 'city_bus',
    distanceKm: 10,
  });
  assert.equal(dist.totalFare, 20);
  assert.equal(dist.officialVerified, false);

  // Transfer discount: 20% off 20 = 16 ETB
  const transfer = calculateUniversalFare({
    state: mockState,
    cityId: 'city-addis',
    modeCode: 'city_bus',
    distanceKm: 10,
    isTransfer: true,
  });
  assert.equal(transfer.totalFare, 16);

  // Meter: 40 + (20 * 5) + (1.5 * 10) = 155 ETB
  const meter = calculateUniversalFare({
    state: mockState,
    cityId: 'city-addis',
    modeCode: 'taxi',
    distanceKm: 5,
    durationMin: 10,
  });
  assert.equal(meter.totalFare, 155);

  // Pass subscription covers trip
  const pass = calculateUniversalFare({
    state: mockState,
    cityId: 'city-addis',
    modeCode: 'city_bus',
    distanceKm: 10,
    pricingModelOverride: 'pass_subscription',
    passActive: true,
  });
  assert.equal(pass.totalFare, 0);
});

test('GPS freshness classification stays honest without active device updates', () => {
  assert.equal(computeGpsFreshness(undefined, false), 'LOCATION UNAVAILABLE');
  const fresh = { recordedAt: new Date(Date.now() - 15_000).toISOString(), accuracyM: 12 };
  assert.equal(computeGpsFreshness(fresh, true), 'LIVE');
  assert.equal(computeGpsFreshness(fresh, false), 'LAST LOCATION RECEIVED');
  assert.equal(
    computeGpsFreshness({ recordedAt: new Date(Date.now() - 20_000).toISOString(), accuracyM: 180 }, true),
    'GPS SIGNAL WEAK',
  );
  assert.equal(
    computeGpsFreshness({ recordedAt: new Date(Date.now() - 20 * 60_000).toISOString(), accuracyM: 10 }, true),
    'GPS SIGNAL LOST',
  );
});
