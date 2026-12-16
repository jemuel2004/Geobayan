export type Role = 'admin' | 'planner' | 'viewer';
export type Level = 'region' | 'province' | 'municipality' | 'barangay';
export type DatasetKind = 'facilities' | 'boundaries' | 'population';
export type FacilityStatus = 'operational' | 'non_operational' | 'under_construction' | 'unknown';
export type NeedClass = 'high' | 'moderate' | 'low';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  organization: string | null;
  /** Profile picture id (see mediaUrl), null when none. */
  avatarId: string | null;
  /** Signed in with a password an administrator set: they must choose their own before anything else. */
  mustChangePassword?: boolean;
  /** Signs in with a code from an authenticator app after the password. */
  twoFactorEnabled?: boolean;
  /** Settings > Security requires two-step sign-in for their role and it is not set up yet. */
  mustSetUpTwoFactor?: boolean;
}

/** Who must use two-step sign-in (Settings > Security). */
export type TwoFactorPolicy = 'optional' | 'admins' | 'everyone';

/** GET /auth/two-factor: the signed-in person's own two-step sign-in. */
export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
  required: boolean;
}

/** POST /auth/two-factor/setup: the new key for the authenticator app. */
export interface TwoFactorSetupKey {
  key: string;
  uri: string;
  qrSvg: string;
}

export interface UserRow extends User {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  mustChangePassword: boolean;
  /** Sign-in with this email is blocked until then (too many wrong passwords); null when not blocked. */
  blockedUntil?: string | null;
  twoFactorEnabled: boolean;
}

/** Settings > Security overview (GET /security/overview). */
export interface SecurityOverview {
  settings: { maxLoginAttempts: number; passwordMinLength: number; sessionHours: number; twoFactor: TwoFactorPolicy; blockMinutes: number[] };
  /** Active accounts, those without two-step sign-in first. */
  twoFactor: { id: string; email: string; fullName: string; role: Role; enabledAt: string | null; recoveryCodesLeft: number }[];
  /** Accounts where wrong codes were typed after the right password in the last 24 hours. */
  wrongCodes: { id: string; email: string; fullName: string; failures: number; lastAt: string }[];
  blockedAddresses: number;
  blockedAccounts: { id: string; email: string; fullName: string; blockedUntil: string }[];
  temporaryPasswords: { id: string; email: string; fullName: string; lastLoginAt: string | null }[];
  last24h: { signins: number; failed: number; blocks: number };
  recent: {
    id: number;
    action: string;
    createdAt: string;
    ip: string | null;
    details: Record<string, unknown>;
    subjectName: string | null;
    subjectEmail: string | null;
    actorEmail: string | null;
  }[];
}

export interface Group {
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface Category {
  code: string;
  groupCode: string;
  groupName: string;
  name: string;
  description: string | null;
  serviceRadiusM: number;
  populationPerFacility: number | null;
  osmTags?: string[];
  sortOrder: number;
  isActive: boolean;
  facilityCount?: number;
}

/** GET /public/density: facilities and residents in a honeycomb of 12 km cells, for the 3D model. */
export interface Density {
  grid: { lon: number; lat: number; lonScale: number; km: number; width: number };
  /** Facility group codes, in the order of the counts in each cell. */
  groups: string[];
  /** Names of cities and municipalities, and their PSGC codes in the same order. */
  places: string[];
  placeCodes?: string[];
  censusYear: number | null;
  /** [col, row, index in places (-1 = none), residents, facilities of each group...] */
  cells: number[][];
}

export interface PublicConfig {
  settings: Record<string, unknown>;
  capabilities: { clusterBelowZoom: number };
  dataVersion: number;
  hasDemoData: boolean;
}

export interface AreaOption {
  psgcCode: string;
  name: string;
  level: Level;
  geoType?: string | null;
  parentName?: string | null;
  parentLevel?: Level | null;
}

export interface AreaDetail {
  psgcCode: string;
  name: string;
  level: Level;
  geoType: string | null;
  parentPsgc: string | null;
  regionPsgc: string | null;
  provincePsgc: string | null;
  municipalityPsgc: string | null;
  regionName: string | null;
  provinceName: string | null;
  municipalityName: string | null;
  parentName: string | null;
  areaKm2: number | null;
  bbox: [number, number, number, number] | null;
  population: number | null;
  households: number | null;
  censusYear: number | null;
  populationBasis: string | null;
  childCount: number;
  facilityCounts: { categoryCode: string; count: number }[];
}

export interface Overview {
  area: AreaOption | null;
  totals: {
    facilities: number;
    verified: number;
    unnamed: number;
    unassigned: number;
    regions: number;
    provinces: number;
    municipalities: number;
    barangays: number;
    population: number | null;
    censusYear: number | null;
  };
  datasets: { total: number; published: number; importing: number; records: number } | null;
  byCategory: { code: string; name: string; groupCode: string; groupName: string; count: number }[];
  byStatus: { status: FacilityStatus; count: number }[];
  barangaysWithout: { code: string; name: string; barangays: number }[];
  recentImports?: {
    id: string;
    status: string;
    fileName: string;
    insertedRows: number;
    totalRows: number;
    createdAt: string;
    datasetId: string;
    datasetName: string;
  }[];
}

/** What a running import is doing: reading the file, saving rows, linking facilities to barangays, finishing. */
export type ImportPhase = 'reading' | 'saving' | 'linking' | 'finishing';

export interface ImportJob {
  id: string;
  datasetId: string;
  fileName: string;
  fileFormat: string;
  fileSize: number | null;
  status: 'queued' | 'running' | 'completed' | 'failed';
  options: Record<string, unknown>;
  phase: ImportPhase | null;
  /** Work done and to do in the current phase (progressTotal 0 = not known yet). */
  progressDone: number;
  progressTotal: number;
  totalRows: number;
  validRows: number;
  insertedRows: number;
  updatedRows: number;
  duplicateRows: number;
  invalidRows: number;
  fixedRows: number;
  errors: { row: number; message: string }[];
  duplicates: { row: number; name: string | null; reason: string; matchId?: number | null }[];
  warnings: string[];
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** One import in a list (GET /import-jobs): counts only, no row details. */
export interface ImportJobSummary {
  id: string;
  datasetId: string;
  datasetName: string;
  kind: DatasetKind;
  fileName: string;
  fileSize: number | null;
  status: ImportJob['status'];
  phase: ImportPhase | null;
  progressDone: number;
  progressTotal: number;
  totalRows: number;
  validRows: number;
  insertedRows: number;
  updatedRows: number;
  duplicateRows: number;
  invalidRows: number;
  fixedRows: number;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Dataset {
  id: string;
  name: string;
  description: string | null;
  kind: DatasetKind;
  sourceName: string | null;
  sourceUrl: string | null;
  license: string | null;
  attribution: string | null;
  coverageArea: string | null;
  status: 'draft' | 'importing' | 'ready' | 'error';
  isPublished: boolean;
  isDemo: boolean;
  recordCount: number;
  quality: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  createdByName: string | null;
  lastJob?: { id: string; status: string; fileName: string; createdAt: string; totalRows: number; insertedRows: number } | null;
  stats?: Record<string, unknown>;
  jobs?: ImportJob[];
}

export interface FacilityListItem {
  id: number;
  name: string | null;
  categoryCode: string;
  categoryName: string;
  groupCode: string;
  status: FacilityStatus;
  isVerified: boolean;
  source: string;
  address: string | null;
  lat: number;
  lon: number;
  barangayName: string | null;
  municipalityName: string | null;
  updatedAt: string;
}

export interface FacilityDetail extends FacilityListItem {
  groupName: string;
  sourceId: string | null;
  capacity: number | null;
  attributes: Record<string, unknown>;
  barangayPsgc: string | null;
  municipalityPsgc: string | null;
  provinceName: string | null;
  regionName: string | null;
  datasetId?: string | null;
  datasetName: string | null;
  datasetSource: string | null;
  datasetLicense: string | null;
  datasetAttribution: string | null;
  /** Photo uploaded by LGU staff (see mediaUrl), null when none. */
  photoId: string | null;
  photoAddedAt: string | null;
  createdAt: string;
}

export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface BarangayAccessRow {
  psgcCode: string;
  name: string;
  municipalityPsgc: string | null;
  municipalityName: string | null;
  areaKm2: number | null;
  population: number | null;
  nearestId: number | null;
  nearestName: string | null;
  distanceM: number | null;
  withinRadiusCount: number;
  accessRatio: number | null;
  insideCount: number;
}

export interface CoverageSummary {
  barangays: number;
  barangaysCovered: number;
  population: number;
  populationCovered: number;
  populationCoverage: number | null;
  barangayCoverage: number | null;
  meanDistanceM: number | null;
  maxDistanceM: number | null;
  barangaysWithoutFacilityInside: number;
}

export interface CoverageResult {
  area: AreaOption;
  category: { code: string; name: string; serviceRadiusM: number };
  radiusM: number;
  summary: CoverageSummary;
  bands: { key: string; label: string; barangays: number; population: number }[];
  byMunicipality: (CoverageSummary & { psgcCode: string; name: string })[];
  rows: BarangayAccessRow[];
  method: string;
}

export interface CategoryGapDetail {
  code: string;
  distanceM: number | null;
  radiusM: number;
  distanceScore: number;
  supplyIndex: number | null;
  supplyScore: number | null;
  withinRadius: boolean;
}

export interface BarangayGap {
  psgcCode: string;
  name: string;
  municipalityName: string | null;
  population: number | null;
  distanceScore: number;
  supplyScore: number | null;
  populationScore: number | null;
  index: number;
  needClass: NeedClass;
  rank: number;
  categories: CategoryGapDetail[];
}

export interface GapResult {
  area: AreaOption;
  categories: { code: string; name: string; serviceRadiusM: number; populationPerFacility: number | null }[];
  weights: { distance: number; supply: number; population: number };
  thresholds: { high: number; moderate: number };
  summary: {
    barangays: number;
    counts: Record<NeedClass, number>;
    population: Record<NeedClass, number>;
    meanIndex: number | null;
    perCategory: { code: string; name: string; barangaysBeyondRadius: number; shareBeyondRadius: number | null }[];
  };
  byMunicipality: { name: string; barangays: number; high: number; meanIndex: number }[];
  rows: BarangayGap[];
}

export interface AreaStatRow {
  psgcCode: string;
  name: string;
  level: Level;
  areaKm2: number | null;
  population: number | null;
  households: number | null;
  censusYear: number | null;
  populationBasis: string | null;
  facilities: number;
  byCategory: Record<string, number>;
  density: number | null;
  facilitiesPer10k: number | null;
  personsPerFacility: number | null;
  needs: { code: string; actual: number; needed: number | null; shortfall: number | null }[];
}

export interface AreaStatsSummary {
  areas: number;
  areasWithPopulation: number;
  population: number;
  facilities: number;
  areaKm2: number;
  facilitiesPer10k: number | null;
  totalShortfall: number;
}

export interface ReportListItem {
  id: string;
  title: string;
  reportType: 'area_profile' | 'accessibility' | 'gap_analysis' | 'dataset_inventory';
  parameters: Record<string, unknown>;
  createdAt: string;
  createdByName: string | null;
}

export interface Report extends ReportListItem {
  result: Record<string, unknown>;
}

export interface Feature<P = Record<string, unknown>> {
  type: 'Feature';
  id?: string | number;
  geometry: { type: string; coordinates: unknown } | null;
  properties: P;
}

export interface FeatureCollection<P = Record<string, unknown>> {
  type: 'FeatureCollection';
  features: Feature<P>[];
  truncated?: boolean;
}

export interface BoundaryProps {
  psgc_code: string;
  name: string;
  level: Level;
  geo_type: string | null;
  parent_psgc: string | null;
  area_km2: number | null;
  population: number | null;
  census_year: number | null;
  facilities: number;
}
