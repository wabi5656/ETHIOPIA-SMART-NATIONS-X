import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { detectJurisdictionAndAuthority } from '../server/src/routes/costOfLivingTenant.ts';
import type { LegalInformationSource, OfficialAuthorityEntry } from '../src/types/costOfLivingTenant.ts';

test('Migration 005 defines all required v8.0, v9.0, and v9.1 tables', () => {
  const sql = fs.readFileSync(
    path.resolve('backend/migrations/005_cost_of_living_and_tenant_protection.sql'),
    'utf8',
  );
  const required = [
    'user_profiles',
    'verified_sellers',
    'products',
    'product_units',
    'market_price_records',
    'advertised_prices',
    'purchase_price_records',
    'purchase_receipts',
    'household_budget_entries',
    'farmer_offers',
    'cooperative_buying_pools',
    'cooperative_pool_members',
    'rental_properties',
    'rental_listings',
    'rental_price_records',
    'landlord_profiles',
    'tenant_profiles',
    'rental_contracts',
    'rental_contract_versions',
    'rental_payments',
    'rental_receipts',
    'rent_increase_requests',
    'rental_notices',
    'rental_disputes',
    'mediation_requests',
    'legal_information_sources',
    'legal_source_versions',
    'official_authorities',
    'consumer_complaints',
    'complaint_evidence',
    'complaint_investigations',
    'institutional_referrals',
    'notifications',
    'audit_logs',
    'administrator_permissions',
  ];
  for (const tbl of required) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl} in migration 005`);
  }
});

test('Jurisdiction detection scopes Addis Ababa Directive 184/2025 ONLY to Addis Ababa and enforces manual fallback', () => {
  const authorities: OfficialAuthorityEntry[] = [
    {
      id: 'aa',
      countryCode: 'ET',
      regionOrCity: 'Addis Ababa',
      subcityScope: 'All Sub-Cities',
      disputeCategory: 'rental_official',
      institutionName: 'Addis Ababa Housing Bureau',
      submissionChannel: 'Manual',
      apiConnected: false,
      notes: '',
    },
    {
      id: 'or',
      countryCode: 'ET',
      regionOrCity: 'Oromia',
      subcityScope: 'City Office',
      disputeCategory: 'rental_official',
      institutionName: 'Oromia Housing Office',
      submissionChannel: 'Manual',
      apiConnected: false,
      notes: '',
    },
  ];
  const laws: LegalInformationSource[] = [
    {
      id: 'law-et-1320-2024',
      countryCode: 'ET',
      jurisdictionLabel: 'Federal',
      title: 'Proclamation 1320/2024',
      instrumentNumber: '1320/2024',
      effectiveDate: '2024',
      lastVerifiedDate: '2026-12-26',
      sourceAuthority: 'Negarit Gazeta',
      verificationStatus: 'official_reference_verify_text',
      summaryEn: '',
      summaryOm: '',
      summaryAm: '',
      caveat: '',
    },
    {
      id: 'law-aa-184-2025',
      countryCode: 'ET',
      jurisdictionLabel: 'Addis Ababa ONLY',
      title: 'Directive 184/2025',
      instrumentNumber: '184/2025',
      effectiveDate: '2025',
      lastVerifiedDate: '2026-12-26',
      sourceAuthority: 'AA Bureau',
      verificationStatus: 'official_reference_verify_text',
      summaryEn: '',
      summaryOm: '',
      summaryAm: '',
      caveat: '',
    },
  ];

  const addis = detectJurisdictionAndAuthority({
    authorities,
    legalSources: laws,
    countryCode: 'ET',
    regionOrCity: 'Addis Ababa',
    subcityOrDistrict: 'Bole',
    woreda: '03',
    domain: 'rental_official',
  });
  assert.equal(addis.apiConnected, false);
  assert.equal(addis.requiredStatus, 'USER SUBMISSION REQUIRED');
  assert.ok(addis.authority.resolvedOfficeLabel.includes('Bole, Woreda 03'));
  assert.equal(addis.applicableLaws.length, 2);

  const adama = detectJurisdictionAndAuthority({
    authorities,
    legalSources: laws,
    countryCode: 'ET',
    regionOrCity: 'Oromia',
    domain: 'rental_official',
  });
  assert.equal(adama.requiredStatus, 'USER SUBMISSION REQUIRED');
  assert.equal(adama.applicableLaws.length, 1);
  assert.equal(adama.applicableLaws[0].id, 'law-et-1320-2024');
});
