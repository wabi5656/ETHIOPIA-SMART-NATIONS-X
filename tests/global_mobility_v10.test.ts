import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildTransportIntelligenceSnapshot } from '../server/src/routes/globalMobilityV10.ts';
import type { PersistedDatabase } from '../server/src/db.ts';
import { ETHIO_SMART_SUITE_CATALOG } from '../src/data/ethioSmartSuiteCatalog.ts';
import { SKILL_TO_INCOME_TRACKS } from '../src/data/skillAcademyCatalog.ts';

test('Migration 006 defines all 11 required Global Smart Mobility v10 PostgreSQL tables', () => {
  const sql = fs.readFileSync(
    path.resolve('backend/migrations/006_global_smart_mobility_v10.sql'),
    'utf8',
  );
  const requiredTables = [
    'vehicle_maintenance_logs',
    'traffic_events',
    'road_incidents',
    'road_maintenance_reports',
    'parking_facilities',
    'parking_sessions',
    'freight_shipments',
    'school_mobility_profiles',
    'institutional_integrations',
    'mobility_notifications',
    'mobility_audit_logs',
  ];
  for (const tbl of requiredTables) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl} in migration 006`);
  }
});

test('AI Transport Intelligence Brain returns honest zero-fake metrics on empty store', () => {
  const emptyDb = {} as PersistedDatabase;
  const snapshot = buildTransportIntelligenceSnapshot(emptyDb);
  assert.equal(snapshot.metrics.activeTrafficReports, 0);
  assert.equal(snapshot.metrics.totalRoadIncidents, 0);
  assert.equal(snapshot.metrics.openRoadMaintenance, 0);
  assert.equal(snapshot.metrics.parkingFacilities, 0);
  assert.equal(snapshot.metrics.freightShipments, 0);
  assert.equal(snapshot.metrics.trackedTransitJourneys, 0);
  assert.equal(snapshot.metrics.fareDiscrepancyComplaints, 0);
  assert.equal(snapshot.metrics.fleetMaintenanceLogs, 0);
  assert.equal(snapshot.recurringIncidentLocations.length, 0);
  assert.ok(snapshot.recommendations[0].toLowerCase().includes('insufficient real operational records'));
  assert.ok(snapshot.dataLimitationNotice.toLowerCase().includes('zero simulated live traffic'));
});

test('AI Transport Intelligence Brain flags recurring corridors and open tickets from real records', () => {
  const seededDb = {
    globalMobilityV10State: {
      maintenanceLogs: [{ id: 'm1' }],
      trafficEvents: [{ id: 't1', status: 'active' }, { id: 't2', status: 'cleared' }],
      roadIncidents: [
        { id: 'i1', city: 'Addis Ababa', corridorOrLocation: 'Bole Road' },
        { id: 'i2', city: 'Addis Ababa', corridorOrLocation: 'Bole Road' },
        { id: 'i3', city: 'Adama', corridorOrLocation: 'Main Ring Road' },
      ],
      roadMaintenance: [
        { id: 'r1', repairStatus: 'OPEN' },
        { id: 'r2', repairStatus: 'COMPLETED' },
      ],
      parkingFacilities: [{ id: 'p1' }],
      parkingSessions: [],
      freightShipments: [{ id: 'f1' }],
      schoolMobilityProfiles: [],
      institutionalIntegrations: [],
      notifications: [],
      auditLogs: [],
    },
    universalTransitState: {
      journeys: [{ id: 'j1' }, { id: 'j2' }],
      complaints: [{ id: 'c1' }],
    },
  } as unknown as PersistedDatabase;

  const snapshot = buildTransportIntelligenceSnapshot(seededDb);
  assert.equal(snapshot.metrics.activeTrafficReports, 1);
  assert.equal(snapshot.metrics.totalRoadIncidents, 3);
  assert.equal(snapshot.metrics.openRoadMaintenance, 1);
  assert.equal(snapshot.metrics.trackedTransitJourneys, 2);
  assert.equal(snapshot.metrics.fareDiscrepancyComplaints, 1);
  assert.equal(snapshot.recurringIncidentLocations[0].location, 'Addis Ababa — Bole Road');
  assert.equal(snapshot.recurringIncidentLocations[0].count, 2);
  assert.ok(snapshot.recommendations.some((r) => r.includes('Bole Road')));
  assert.ok(snapshot.recommendations.some((r) => r.includes('open road maintenance')));
  assert.ok(snapshot.recommendations.some((r) => r.includes('fare complaint')));
});

test('Restored catalog files remain intact and linked', () => {
  assert.equal(ETHIO_SMART_SUITE_CATALOG.length, 25);
  assert.equal(SKILL_TO_INCOME_TRACKS.length, 16);
  const mobilityEntry = ETHIO_SMART_SUITE_CATALOG.find((e) => e.id === 'mobility');
  assert.ok(mobilityEntry, 'Missing mobility entry in ETHIO_SMART_SUITE_CATALOG');
  assert.equal(mobilityEntry?.targetModule, 'global-mobility-x');
});
