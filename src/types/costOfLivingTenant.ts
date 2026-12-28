export type GovComplaintStatus =
  | 'DRAFT'
  | 'READY FOR SUBMISSION'
  | 'USER SUBMISSION REQUIRED'
  | 'SUBMITTED'
  | 'OFFICIALLY ACKNOWLEDGED'
  | 'UNDER REVIEW'
  | 'ADDITIONAL INFORMATION REQUIRED'
  | 'MEDIATION'
  | 'RESOLVED'
  | 'REFERRED'
  | 'CLOSED';

export interface ProductUnitDef {
  code: string;
  labelEn: string;
  labelOm: string;
  labelAm: string;
}

export interface MarketPriceRecord {
  id: string;
  productName: string;
  category: string;
  unitCode: string;
  priceAmount: number;
  currencyCode: string;
  region: string;
  city: string;
  marketName: string;
  sourceLabel: string;
  submittedByAccountId: string;
  submittedByName: string;
  verificationStatus: 'user_reported_unverified' | 'verified' | 'flagged' | 'outdated';
  collectedDate: string;
  createdAt: string;
}

export interface PriceDiscrepancyRecord {
  id: string;
  userAccountId: string;
  productName: string;
  unitCode: string;
  advertisedAmount: number | null;
  agreedAmount: number | null;
  actualChargedAmount: number;
  discrepancyAmount: number | null;
  currencyCode: string;
  sellerOrMarket: string;
  city: string;
  receiptRef: string;
  evidenceSha256?: string;
  notes: string;
  createdAt: string;
}

export interface FarmerOfferRecord {
  id: string;
  sellerAccountId: string;
  sellerName: string;
  sellerType: 'farmer' | 'cooperative' | 'wholesaler' | 'small_business';
  productName: string;
  quantityAvailable: number;
  unitCode: string;
  unitPrice: number;
  deliveryFee: number;
  serviceFee: number;
  region: string;
  city: string;
  verifiedSeller: boolean;
  active: boolean;
  createdAt: string;
}

export interface FarmerOrderRequest {
  id: string;
  offerId: string;
  productName: string;
  buyerAccountId: string;
  buyerName: string;
  quantity: number;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  totalEstimated: number;
  paymentStatus: 'request_only_no_online_settlement';
  status: 'requested' | 'seller_confirmed' | 'cancelled';
  createdAt: string;
}

export interface HouseholdBudgetEntry {
  id: string;
  userAccountId: string;
  entryType: 'income' | 'expense_essential' | 'expense_optional' | 'saving';
  category: string;
  amount: number;
  currencyCode: string;
  periodDate: string;
  note: string;
  createdAt: string;
}

export interface CooperativeBuyingPool {
  id: string;
  creatorAccountId: string;
  creatorName: string;
  title: string;
  productName: string;
  unitCode: string;
  targetQuantity: number;
  unitPrice: number;
  estimatedDeliveryTotal: number;
  city: string;
  status: 'open' | 'target_reached' | 'cancelled' | 'completed';
  members: Array<{
    userAccountId: string;
    memberName: string;
    quantityPledged: number;
    consentGranted: boolean;
    idempotencyKey: string;
    estimatedShare: number;
    joinedAt: string;
  }>;
  createdAt: string;
}

export interface RentalListingRecord {
  id: string;
  landlordAccountId: string;
  landlordName: string;
  countryCode: string;
  region: string;
  city: string;
  subcityOrDistrict: string;
  woreda: string;
  propertyType: 'house' | 'room' | 'apartment' | 'condominium' | 'commercial';
  title: string;
  monthlyRent: number;
  depositAmount: number;
  serviceCharges: number;
  currencyCode: string;
  bedrooms: number;
  verificationStatus: 'unverified' | 'verified' | 'flagged_suspicious';
  duplicateFingerprint: string;
  suspiciousFlagCount: number;
  active: boolean;
  updatedAt: string;
}

export interface RentalContractRecord {
  id: string;
  contractRef: string;
  landlordAccountId: string;
  landlordName: string;
  tenantAccountId?: string;
  tenantName: string;
  countryCode: string;
  region: string;
  city: string;
  subcityOrDistrict: string;
  woreda: string;
  propertyAddress: string;
  propertyType: 'house' | 'room' | 'apartment' | 'condominium' | 'commercial';
  monthlyRent: number;
  depositAmount: number;
  additionalCharges: number;
  currencyCode: string;
  startDate: string;
  durationMonths: number;
  paymentChannel: 'bank_transfer' | 'electronic_channel' | 'receipted_cash';
  maintenanceTerms: string;
  increaseTerms: string;
  renewalTerms: string;
  terminationNoticeDays: number;
  disputeTerms: string;
  landlordConfirmed: boolean;
  tenantConfirmed: boolean;
  status: 'draft' | 'awaiting_confirmation' | 'active' | 'terminated' | 'disputed';
  versionNum: number;
  verificationSha256: string;
  versions: Array<{ versionNum: number; note: string; sha256: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface RentIncreaseRequestRecord {
  id: string;
  contractId: string;
  contractRef: string;
  proposedByAccountId: string;
  existingRent: number;
  proposedRent: number;
  increasePct: number;
  currencyCode: string;
  effectiveDate: string;
  reason: string;
  contractCheckNote: string;
  jurisdictionLawNote: string;
  status: 'pending_tenant_review' | 'accepted' | 'disputed' | 'mediation_requested' | 'withdrawn';
  tenantResponse?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LegalInformationSource {
  id: string;
  countryCode: string;
  jurisdictionLabel: string;
  title: string;
  instrumentNumber: string;
  effectiveDate: string;
  lastVerifiedDate: string;
  sourceAuthority: string;
  verificationStatus: 'official_reference_verify_text' | 'verified_current' | 'needs_update';
  summaryEn: string;
  summaryOm: string;
  summaryAm: string;
  caveat: string;
}

export interface OfficialAuthorityEntry {
  id: string;
  countryCode: string;
  regionOrCity: string;
  subcityScope: string;
  disputeCategory: string;
  institutionName: string;
  submissionChannel: string;
  apiConnected: boolean;
  notes: string;
}

export interface UnifiedComplaintCase {
  id: string;
  caseRef: string;
  reporterAccountId: string;
  reporterName: string;
  partyRole: 'consumer' | 'tenant' | 'landlord';
  domain: 'market_price' | 'rental_official' | 'marketplace' | 'contract';
  category: string;
  countryCode: string;
  regionOrCity: string;
  subcityOrDistrict: string;
  woreda: string;
  targetAuthorityName: string;
  submissionMethod: 'manual_packet_user_submission' | 'internal_review';
  sharingConsentGranted: boolean;
  officialAckNumber?: string;
  subjectTitle: string;
  description: string;
  amountExpected: number | null;
  amountCharged: number | null;
  currencyCode: string;
  status: GovComplaintStatus;
  nextRequiredAction: string;
  evidenceItems: Array<{
    id: string;
    submittedByAccountId: string;
    partyLabel: string;
    evidenceType: string;
    summaryNote: string;
    sha256Hash: string;
    createdAt: string;
  }>;
  history: Array<{
    status: GovComplaintStatus;
    actorName: string;
    note: string;
    at: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface LivingTenantAuditEntry {
  id: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface CostOfLivingTenantState {
  units: ProductUnitDef[];
  marketPrices: MarketPriceRecord[];
  priceDiscrepancies: PriceDiscrepancyRecord[];
  farmerOffers: FarmerOfferRecord[];
  farmerRequests: FarmerOrderRequest[];
  budgetEntries: HouseholdBudgetEntry[];
  coopPools: CooperativeBuyingPool[];
  rentalListings: RentalListingRecord[];
  rentalContracts: RentalContractRecord[];
  rentIncreaseRequests: RentIncreaseRequestRecord[];
  legalSources: LegalInformationSource[];
  officialAuthorities: OfficialAuthorityEntry[];
  complaints: UnifiedComplaintCase[];
  auditLogs: LivingTenantAuditEntry[];
}
