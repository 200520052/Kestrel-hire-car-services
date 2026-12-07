import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuthRole,
  AuthStatus,
  BookedDateRange,
  ProcessEventType,
  ProcessLog,
  PromoCode,
  Quotation,
  SiteSettings,
  Vehicle,
} from '../src/types.ts';
import {
  hashPasscode,
  verifyConstantTimeString,
  verifyPasscodeHash,
} from './auth.ts';

interface AuthCredentialsStore {
  adminHash: string | null;
  superAdminHash: string | null;
}

export interface FleetDatabase {
  vehicles: Vehicle[];
  quotations: Quotation[];
  processLogs: ProcessLog[];
  promoCodes: PromoCode[];
  settings: SiteSettings;
  auth: AuthCredentialsStore;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'fleet-db.json');

function buildInitialVehicles(): Vehicle[] {
  return [
    {
      id: 'veh-toyota-axio',
      name: 'Toyota Axio',
      tier: 'Saloon',
      categoryLabel: 'Standard Saloon',
      dailyRate: 4000,
      seats: 5,
      transmission: 'Automatic',
      fuelType: 'Petrol',
      luggage: 3,
      status: 'Available',
      imagePath: '/src/assets/images/car_saloon_axio_1796304662775.jpg',
      highlights: ['Fuel-efficient urban drive', 'Dual-zone A/C', 'Bluetooth audio'],
    },
    {
      id: 'veh-nissan-note',
      name: 'Nissan Note',
      tier: 'Saloon',
      categoryLabel: 'Compact Saloon',
      dailyRate: 3500,
      seats: 5,
      transmission: 'Automatic',
      fuelType: 'Hybrid',
      luggage: 2,
      status: 'Available',
      imagePath: '/src/assets/images/car_saloon_note_1796304662566.jpg',
      highlights: ['Eco hybrid efficiency', 'Easy city parking', 'Rear parking camera'],
    },
    {
      id: 'veh-toyota-premio',
      name: 'Toyota Premio',
      tier: 'Saloon',
      categoryLabel: 'Executive Saloon',
      dailyRate: 5500,
      seats: 5,
      transmission: 'Automatic',
      fuelType: 'Petrol',
      luggage: 4,
      status: 'Available',
      imagePath: '/src/assets/images/car_saloon_premio_1796304662863.jpg',
      highlights: ['Spacious rear legroom', 'Wood-trim cabin', 'Corporate travel favorite'],
    },
    {
      id: 'veh-range-rover-2024',
      name: 'Range Rover Autobiography 2024',
      tier: 'SUV',
      categoryLabel: 'Flagship Luxury SUV',
      dailyRate: 45000,
      seats: 5,
      transmission: 'Automatic',
      fuelType: 'Hybrid',
      luggage: 5,
      status: 'Available',
      imagePath: '/src/assets/images/car_suv_range_rover_1796304664034.jpg',
      highlights: ['2024 Executive spec', 'Meridian signature sound', 'VIP & diplomatic hire'],
    },
    {
      id: 'veh-toyota-land-cruiser',
      name: 'Toyota Land Cruiser',
      tier: 'SUV',
      categoryLabel: 'Executive 4x4 SUV',
      dailyRate: 25000,
      seats: 7,
      transmission: 'Automatic',
      fuelType: 'Diesel',
      luggage: 6,
      status: 'Available',
      imagePath: '/src/assets/images/car_suv_land_cruiser_1796304663968.jpg',
      highlights: ['Full-time 4WD', 'All-terrain suspension', 'Long-distance & safari ready'],
    },
    {
      id: 'veh-toyota-kakadu',
      name: 'Toyota Kakadu',
      tier: 'SUV',
      categoryLabel: 'Prado Kakadu 4x4 SUV',
      dailyRate: 18000,
      seats: 7,
      transmission: 'Automatic',
      fuelType: 'Diesel',
      luggage: 5,
      status: 'Available',
      imagePath: '/assets/aistudio/image_f8ab6336.png',
      highlights: ['7-seat leather interior', 'Adaptive terrain control', 'Sunroof & cool box'],
    },
  ];
}

function buildInitialSettings(): SiteSettings {
  const envWhatsapp = (process.env.WHATSAPP_BUSINESS_NUMBER || '').replace(/[^\d]/g, '');
  return {
    companyName: 'Kestrel Fleet & Hire',
    whatsappNumber: envWhatsapp || '254700123456',
    supportEmail: 'reservations@kesthelfleet.com',
    currency: 'KES',
    chauffeurDailyFee: 3000,
    airportTransferFee: 2500,
    upcountryPermitFee: 3500,
    childSeatFee: 1000,
    multiDayDiscountThreshold: 7,
    multiDayDiscountPercent: 10,
    enableChauffeurOption: true,
    enableMultiDayDiscount: true,
    enableAddOns: true,
    enablePromoCodes: true,
    depositPercent: 25,
    paymentLinkUrl: '',
    paymentInstructions:
      'A 25% booking deposit locks your vehicle and driver schedule. Pay via M-Pesa, bank transfer, or card link once confirmed on WhatsApp.',
    maintenanceMode: false,
    supabaseSyncEnabled: false,
    quoteTermsNote:
      'Daily rates cover 24-hour hire periods with standard comprehensive insurance. Final vehicle dispatch is confirmed upon verification via WhatsApp.',
  };
}

function buildInitialPromoCodes(): PromoCode[] {
  return [
    {
      id: 'promo-corp10',
      code: 'CORP10',
      discountPercent: 10,
      label: 'Corporate Partner (10% off)',
      active: true,
    },
    {
      id: 'promo-weekend5',
      code: 'WEEKEND5',
      discountPercent: 5,
      label: 'Weekend Hire (5% off)',
      active: true,
    },
  ];
}

function buildInitialDatabase(): FleetDatabase {
  const now = new Date().toISOString();
  return {
    vehicles: buildInitialVehicles(),
    quotations: [],
    promoCodes: buildInitialPromoCodes(),
    processLogs: [
      {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: now,
        eventType: 'HEALTH_CHECK',
        actor: 'system',
        status: 'OK',
        message: 'Fleet quotation store initialized with Saloon and SUV tiers.',
        meta: {
          vehicleCount: 6,
        },
      },
    ],
    settings: buildInitialSettings(),
    auth: {
      adminHash: null,
      superAdminHash: null,
    },
  };
}

function ensureStoreLoaded(): FleetDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = buildInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FleetDatabase>;
    const defaults = buildInitialDatabase();
    return {
      vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : defaults.vehicles,
      quotations: Array.isArray(parsed.quotations) ? parsed.quotations : defaults.quotations,
      promoCodes: Array.isArray(parsed.promoCodes) ? parsed.promoCodes : defaults.promoCodes,
      processLogs: Array.isArray(parsed.processLogs) ? parsed.processLogs : defaults.processLogs,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
      auth: {
        adminHash: parsed.auth?.adminHash ?? null,
        superAdminHash: parsed.auth?.superAdminHash ?? null,
      },
    };
  } catch {
    const fallback = buildInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
}

let dbCache: FleetDatabase = ensureStoreLoaded();

function persistDatabase(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(dbCache, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function getDatabaseSnapshot(): FleetDatabase {
  return dbCache;
}

export function getConfirmedBookedRanges(): Record<string, BookedDateRange[]> {
  const map: Record<string, BookedDateRange[]> = {};
  for (const quote of dbCache.quotations) {
    if (quote.status !== 'Confirmed') continue;
    if (!map[quote.vehicleId]) {
      map[quote.vehicleId] = [];
    }
    map[quote.vehicleId].push({
      pickupDate: quote.pickupDate,
      returnDate: quote.returnDate,
    });
  }
  return map;
}

export function findDateConflict(
  vehicleId: string,
  pickupDate: string,
  returnDate: string
): BookedDateRange | null {
  for (const quote of dbCache.quotations) {
    if (quote.vehicleId !== vehicleId || quote.status !== 'Confirmed') continue;
    // Standard half-open date interval overlap check [pickupDate, returnDate)
    if (pickupDate < quote.returnDate && returnDate > quote.pickupDate) {
      return {
        pickupDate: quote.pickupDate,
        returnDate: quote.returnDate,
      };
    }
  }
  return null;
}

export function appendProcessLog(
  eventType: ProcessEventType,
  actor: string,
  status: 'OK' | 'WARN' | 'ERROR',
  message: string,
  meta?: Record<string, string | number | boolean>
): ProcessLog {
  const entry: ProcessLog = {
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    eventType,
    actor,
    status,
    message,
    meta,
  };
  dbCache.processLogs = [entry, ...dbCache.processLogs].slice(0, 250);
  persistDatabase();
  return entry;
}

export function getAuthStatus(): AuthStatus {
  const adminEnv = (process.env.ADMIN_PASSCODE || '').trim();
  const superEnv = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  return {
    adminConfigured: Boolean(adminEnv || dbCache.auth.adminHash),
    superAdminConfigured: Boolean(superEnv || dbCache.auth.superAdminHash),
    adminUsesEnv: Boolean(adminEnv),
    superAdminUsesEnv: Boolean(superEnv),
  };
}

export function claimRolePasscode(
  role: AuthRole,
  passcode: string
): { ok: true } | { ok: false; reason: string; status: number } {
  const envVal =
    role === 'admin'
      ? (process.env.ADMIN_PASSCODE || '').trim()
      : (process.env.SUPER_ADMIN_PASSCODE || '').trim();

  if (envVal) {
    return {
      ok: false,
      reason: 'Passcode is already managed by server environment configuration.',
      status: 409,
    };
  }

  const alreadySet =
    role === 'admin'
      ? Boolean(dbCache.auth.adminHash)
      : Boolean(dbCache.auth.superAdminHash);

  if (alreadySet) {
    return {
      ok: false,
      reason: 'Passcode has already been claimed. Please sign in instead.',
      status: 409,
    };
  }

  const hash = hashPasscode(passcode);
  if (role === 'admin') {
    dbCache.auth.adminHash = hash;
  } else {
    dbCache.auth.superAdminHash = hash;
  }
  persistDatabase();
  return { ok: true };
}

export function verifyRolePasscode(role: AuthRole, passcode: string): boolean {
  const envVal =
    role === 'admin'
      ? (process.env.ADMIN_PASSCODE || '').trim()
      : (process.env.SUPER_ADMIN_PASSCODE || '').trim();

  if (envVal) {
    return verifyConstantTimeString(passcode, envVal);
  }

  const storedHash =
    role === 'admin' ? dbCache.auth.adminHash : dbCache.auth.superAdminHash;
  if (!storedHash) return false;
  return verifyPasscodeHash(passcode, storedHash);
}

export function updateClaimedPasscode(
  role: AuthRole,
  newPasscode: string
): { ok: true } | { ok: false; reason: string } {
  const envVal =
    role === 'admin'
      ? (process.env.ADMIN_PASSCODE || '').trim()
      : (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envVal) {
    return {
      ok: false,
      reason: `Cannot overwrite ${role} passcode while environment secret is set.`,
    };
  }
  const hash = hashPasscode(newPasscode);
  if (role === 'admin') {
    dbCache.auth.adminHash = hash;
  } else {
    dbCache.auth.superAdminHash = hash;
  }
  persistDatabase();
  return { ok: true };
}

export function saveAllData(): void {
  persistDatabase();
}
