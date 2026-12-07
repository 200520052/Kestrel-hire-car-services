import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  AuthRole,
  CurrencyCode,
  PromoCode,
  Quotation,
  QuotationStatus,
  ServiceMode,
  SiteSettings,
  Vehicle,
  VehicleStatus,
  VehicleTier,
} from './src/types.ts';
import {
  extractBearerToken,
  signSessionToken,
  verifySessionToken,
} from './server/auth.ts';
import {
  appendProcessLog,
  claimRolePasscode,
  findDateConflict,
  getAuthStatus,
  getConfirmedBookedRanges,
  getDatabaseSnapshot,
  saveAllData,
  updateClaimedPasscode,
  verifyRolePasscode,
} from './server/store.ts';
import {
  SUPABASE_SCHEMA_SQL,
  deleteVehicleFromSupabase,
  getSupabaseStatus,
  syncProcessLogToSupabase,
  syncQuotationToSupabase,
  syncSettingsToSupabase,
  syncVehicleToSupabase,
  testSupabaseConnection,
} from './server/supabaseBridge.ts';

interface AuthenticatedRequest extends Request {
  authRole?: AuthRole;
}

const VALID_TIERS: VehicleTier[] = ['Saloon', 'SUV', 'Executive'];
const VALID_VEHICLE_STATUSES: VehicleStatus[] = ['Available', 'Booked', 'Maintenance'];
const VALID_QUOTATION_STATUSES: QuotationStatus[] = [
  'Pending',
  'WhatsApp Sent',
  'Confirmed',
  'Completed',
  'Cancelled',
];
const VALID_CURRENCIES: CurrencyCode[] = ['USD', 'KES', 'GBP', 'EUR'];

function requireRole(allowedRoles: AuthRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload || !allowedRoles.includes(payload.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    req.authRole = payload.role;
    next();
  };
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseDaysBetween(pickupDate: string, returnDate: string): number {
  const start = new Date(`${pickupDate}T00:00:00Z`).getTime();
  const end = new Date(`${returnDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return 1;
  }
  const diffDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
  return Math.max(1, Math.min(365, diffDays));
}

function maybeSyncLog(log: ReturnType<typeof appendProcessLog>, syncEnabled: boolean): void {
  if (!syncEnabled) return;
  void syncProcessLogToSupabase(log);
}

function sanitizeHttpUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  // Public bootstrap
  app.get('/api/public/bootstrap', (_req, res) => {
    const db = getDatabaseSnapshot();
    res.json({
      vehicles: db.vehicles,
      settings: db.settings,
      bookedRanges: getConfirmedBookedRanges(),
      authStatus: getAuthStatus(),
    });
  });

  // Public Promo Code Validation
  app.post('/api/public/promo/check', (req, res) => {
    const db = getDatabaseSnapshot();
    if (!db.settings.enablePromoCodes) {
      res.status(400).json({ valid: false, error: 'Promo codes are currently disabled.' });
      return;
    }
    const codeInput = sanitizeText(req.body?.code, 24).toUpperCase();
    if (!codeInput) {
      res.status(400).json({ valid: false, error: 'Enter a promo code.' });
      return;
    }
    const found = db.promoCodes.find(
      (p) => p.active && p.code.toUpperCase() === codeInput
    );
    if (!found) {
      res.status(404).json({ valid: false, error: 'Promo code not recognized or inactive.' });
      return;
    }
    res.json({
      valid: true,
      code: found.code,
      discountPercent: found.discountPercent,
      label: found.label,
    });
  });

  // Auth status & login / one-time claim
  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthStatus());
  });

  app.post('/api/auth/claim', (req, res) => {
    const role = req.body?.role as AuthRole;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

    if (role !== 'admin' && role !== 'super_admin') {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    if (passcode.length < 6 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode must be between 6 and 64 characters.' });
      return;
    }

    const result = claimRolePasscode(role, passcode);
    if (!result.ok) {
      res.status(result.status).json({ error: result.reason });
      return;
    }

    const db = getDatabaseSnapshot();
    const log = appendProcessLog(
      'AUTH_EVENT',
      role,
      'OK',
      `Initial ${role === 'super_admin' ? 'Super Admin' : 'Admin'} passcode claimed and hashed on server.`
    );
    maybeSyncLog(log, db.settings.supabaseSyncEnabled);

    const token = signSessionToken(role);
    res.status(201).json({
      token,
      role,
      authStatus: getAuthStatus(),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const role = req.body?.role as AuthRole;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';

    if (role !== 'admin' && role !== 'super_admin') {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    if (!passcode) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }

    const valid = verifyRolePasscode(role, passcode);
    const db = getDatabaseSnapshot();

    if (!valid) {
      const warnLog = appendProcessLog(
        'AUTH_EVENT',
        'guest',
        'WARN',
        `Failed ${role === 'super_admin' ? 'Super Admin' : 'Admin'} sign-in attempt.`
      );
      maybeSyncLog(warnLog, db.settings.supabaseSyncEnabled);
      res.status(401).json({ error: 'Incorrect passcode.' });
      return;
    }

    const okLog = appendProcessLog(
      'AUTH_EVENT',
      role,
      'OK',
      `${role === 'super_admin' ? 'Super Admin' : 'Admin'} session authenticated.`
    );
    maybeSyncLog(okLog, db.settings.supabaseSyncEnabled);

    const token = signSessionToken(role);
    res.json({
      token,
      role,
      authStatus: getAuthStatus(),
    });
  });

  // Public Quotation submission
  app.post('/api/public/quotations', async (req, res) => {
    const db = getDatabaseSnapshot();
    if (db.settings.maintenanceMode) {
      res.status(503).json({
        error: 'Quotation submissions are temporarily paused for fleet maintenance.',
      });
      return;
    }

    const vehicleId = sanitizeText(req.body?.vehicleId, 80);
    const pickupDate = sanitizeText(req.body?.pickupDate, 20);
    const returnDate = sanitizeText(req.body?.returnDate, 20);
    const requestedDays = Number(req.body?.days);
    const serviceMode: ServiceMode =
      req.body?.serviceMode === 'Chauffeur-Driven' && db.settings.enableChauffeurOption
        ? 'Chauffeur-Driven'
        : 'Self-Drive';
    const rawAddOns: string[] = Array.isArray(req.body?.addOns)
      ? req.body.addOns.filter((item: unknown): item is string => typeof item === 'string')
      : [];

    const clientName = sanitizeText(req.body?.clientName, 80);
    const clientPhone = sanitizeText(req.body?.clientPhone, 32);
    const clientEmail = sanitizeText(req.body?.clientEmail, 100);
    const pickupLocation = sanitizeText(req.body?.pickupLocation, 120);
    const notes = sanitizeText(req.body?.notes, 500);
    const promoInput = sanitizeText(req.body?.promoCode, 24).toUpperCase();

    const vehicle = db.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) {
      res.status(404).json({ error: 'Selected vehicle was not found in the fleet.' });
      return;
    }
    if (!clientName || !clientPhone) {
      res.status(400).json({ error: 'Client name and phone number are required.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate) || !/^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
      res.status(400).json({ error: 'Valid pickup and return dates are required.' });
      return;
    }

    const conflict = findDateConflict(vehicle.id, pickupDate, returnDate);
    if (conflict) {
      res.status(409).json({
        error: `${vehicle.name} already has a confirmed booking from ${conflict.pickupDate} to ${conflict.returnDate}. Please choose different dates or another vehicle.`,
      });
      return;
    }

    const computedDays =
      Number.isFinite(requestedDays) && requestedDays >= 1 && requestedDays <= 365
        ? Math.floor(requestedDays)
        : parseDaysBetween(pickupDate, returnDate);

    // Server-authoritative pricing calculation
    const baseTotal = vehicle.dailyRate * computedDays;
    const chauffeurFeeTotal =
      serviceMode === 'Chauffeur-Driven' ? db.settings.chauffeurDailyFee * computedDays : 0;

    const allowedAddOns: string[] = [];
    let addOnsTotal = 0;
    if (db.settings.enableAddOns) {
      if (rawAddOns.includes('Airport Transfer')) {
        allowedAddOns.push('Airport Transfer');
        addOnsTotal += db.settings.airportTransferFee;
      }
      if (rawAddOns.includes('Upcountry Permit')) {
        allowedAddOns.push('Upcountry Permit');
        addOnsTotal += db.settings.upcountryPermitFee;
      }
      if (rawAddOns.includes('Child Safety Seat')) {
        allowedAddOns.push('Child Safety Seat');
        addOnsTotal += db.settings.childSeatFee;
      }
    }

    const subtotal = baseTotal + chauffeurFeeTotal + addOnsTotal;
    const qualifiesDiscount =
      db.settings.enableMultiDayDiscount &&
      computedDays >= db.settings.multiDayDiscountThreshold &&
      db.settings.multiDayDiscountPercent > 0;
    const discountAmount = qualifiesDiscount
      ? Math.round((baseTotal * db.settings.multiDayDiscountPercent) / 100)
      : 0;

    let appliedPromoCode: string | null = null;
    let promoDiscountAmount = 0;
    if (db.settings.enablePromoCodes && promoInput) {
      const promo = db.promoCodes.find(
        (p) => p.active && p.code.toUpperCase() === promoInput
      );
      if (promo && promo.discountPercent > 0) {
        appliedPromoCode = promo.code;
        const afterMultiDay = Math.max(0, baseTotal - discountAmount);
        promoDiscountAmount = Math.round((afterMultiDay * promo.discountPercent) / 100);
      }
    }

    const totalAmount = Math.max(0, subtotal - discountAmount - promoDiscountAmount);
    const depositPercent = Math.max(0, Math.min(100, db.settings.depositPercent || 0));
    const depositAmount =
      depositPercent > 0 ? Math.round((totalAmount * depositPercent) / 100) : 0;

    const now = new Date().toISOString();
    const referenceCode = `QT-${new Date().getFullYear()}-${String(
      1000 + db.quotations.length + 1
    )}`;

    const quotation: Quotation = {
      id: `qt-${crypto.randomUUID().slice(0, 8)}`,
      referenceCode,
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      vehicleTier: vehicle.tier,
      dailyRate: vehicle.dailyRate,
      pickupDate,
      returnDate,
      days: computedDays,
      serviceMode,
      chauffeurFeeTotal,
      addOns: allowedAddOns,
      addOnsTotal,
      discountAmount,
      promoCode: appliedPromoCode,
      promoDiscountAmount,
      totalAmount,
      depositAmount,
      currency: db.settings.currency,
      clientName,
      clientPhone,
      clientEmail,
      pickupLocation: pickupLocation || 'City Center / Main Office',
      notes,
      status: 'Pending',
      whatsappDispatched: false,
      createdAt: now,
      updatedAt: now,
    };

    db.quotations = [quotation, ...db.quotations].slice(0, 500);
    saveAllData();

    const log = appendProcessLog(
      'QUOTE_CREATED',
      clientName,
      'OK',
      `Quotation ${referenceCode} generated for ${vehicle.name} (${computedDays}d, ${db.settings.currency} ${totalAmount}).`,
      {
        referenceCode,
        vehicleId: vehicle.id,
        days: computedDays,
        totalAmount,
      }
    );

    if (db.settings.supabaseSyncEnabled) {
      const qErr = await syncQuotationToSupabase(quotation);
      await syncProcessLogToSupabase(log);
      if (qErr) {
        appendProcessLog('SUPABASE_SYNC', 'system', 'WARN', `Supabase quote sync note: ${qErr}`);
      }
    }

    res.status(201).json({ quotation });
  });

  app.post('/api/public/quotations/:id/whatsapp', async (req, res) => {
    const db = getDatabaseSnapshot();
    const id = sanitizeText(req.params.id, 60);
    const quote = db.quotations.find((q) => q.id === id);
    if (!quote) {
      res.status(404).json({ error: 'Quotation not found.' });
      return;
    }

    quote.whatsappDispatched = true;
    if (quote.status === 'Pending') {
      quote.status = 'WhatsApp Sent';
    }
    quote.updatedAt = new Date().toISOString();
    saveAllData();

    const log = appendProcessLog(
      'WHATSAPP_DISPATCHED',
      quote.clientName,
      'OK',
      `Client opened WhatsApp dispatch for ${quote.referenceCode} (${quote.vehicleName}).`,
      {
        referenceCode: quote.referenceCode,
      }
    );

    if (db.settings.supabaseSyncEnabled) {
      await syncQuotationToSupabase(quote);
      await syncProcessLogToSupabase(log);
    }

    res.json({ quotation: quote });
  });

  // Admin routes: Overall site success, commercial performance, quotations queue & promo campaigns
  app.get('/api/admin/overview', requireRole(['admin', 'super_admin']), (_req, res) => {
    const db = getDatabaseSnapshot();
    const totalQuotations = db.quotations.length;
    const pendingQuotations = db.quotations.filter(
      (q) => q.status === 'Pending' || q.status === 'WhatsApp Sent'
    ).length;
    const confirmedQuotations = db.quotations.filter(
      (q) => q.status === 'Confirmed' || q.status === 'Completed'
    ).length;
    const cancelledQuotations = db.quotations.filter((q) => q.status === 'Cancelled').length;
    const whatsappDispatchedCount = db.quotations.filter((q) => q.whatsappDispatched).length;
    const availableVehicles = db.vehicles.filter((v) => v.status === 'Available').length;

    const confirmedRevenue = db.quotations
      .filter((q) => q.status === 'Confirmed' || q.status === 'Completed')
      .reduce((sum, q) => sum + q.totalAmount, 0);

    const estimatedPipelineValue = db.quotations
      .filter((q) => q.status !== 'Cancelled')
      .reduce((sum, q) => sum + q.totalAmount, 0);

    const conversionRate =
      totalQuotations > 0 ? Math.round((confirmedQuotations / totalQuotations) * 100) : 0;
    const whatsappDispatchRate =
      totalQuotations > 0 ? Math.round((whatsappDispatchedCount / totalQuotations) * 100) : 0;

    const vehiclePerformance = db.vehicles.map((v) => {
      const vQuotes = db.quotations.filter((q) => q.vehicleId === v.id);
      const vConfirmed = vQuotes.filter(
        (q) => q.status === 'Confirmed' || q.status === 'Completed'
      );
      const revenue = vConfirmed.reduce((sum, q) => sum + q.totalAmount, 0);
      return {
        vehicleId: v.id,
        vehicleName: v.name,
        tier: v.tier,
        dailyRate: v.dailyRate,
        status: v.status,
        quotesCount: vQuotes.length,
        confirmedCount: vConfirmed.length,
        revenue,
      };
    });

    const tierNames = Array.from(new Set(db.vehicles.map((v) => v.tier)));
    const tierSummary = tierNames.map((tier) => {
      const tierVehicles = db.vehicles.filter((v) => v.tier === tier);
      const tierQuotes = db.quotations.filter((q) => q.vehicleTier === tier);
      const tierConfirmed = tierQuotes.filter(
        (q) => q.status === 'Confirmed' || q.status === 'Completed'
      );
      return {
        tier,
        vehicleCount: tierVehicles.length,
        quotesCount: tierQuotes.length,
        confirmedCount: tierConfirmed.length,
        revenue: tierConfirmed.reduce((sum, q) => sum + q.totalAmount, 0),
      };
    });

    res.json({
      quotations: db.quotations,
      vehicles: db.vehicles,
      promoCodes: db.promoCodes,
      settings: db.settings,
      vehiclePerformance,
      tierSummary,
      stats: {
        totalQuotations,
        pendingQuotations,
        confirmedQuotations,
        cancelledQuotations,
        whatsappDispatchedCount,
        whatsappDispatchRate,
        conversionRate,
        availableVehicles,
        totalVehicles: db.vehicles.length,
        confirmedRevenue,
        estimatedPipelineValue,
      },
    });
  });

  app.patch(
    '/api/admin/quotations/:id',
    requireRole(['admin', 'super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const id = sanitizeText(req.params.id, 60);
      const nextStatus = req.body?.status as QuotationStatus;
      if (!VALID_QUOTATION_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid quotation status.' });
        return;
      }
      const quote = db.quotations.find((q) => q.id === id);
      if (!quote) {
        res.status(404).json({ error: 'Quotation not found.' });
        return;
      }

      const prevStatus = quote.status;
      quote.status = nextStatus;
      quote.updatedAt = new Date().toISOString();
      saveAllData();

      const log = appendProcessLog(
        'QUOTE_STATUS_UPDATED',
        req.authRole || 'admin',
        'OK',
        `Quotation ${quote.referenceCode} changed from ${prevStatus} to ${nextStatus}.`,
        {
          referenceCode: quote.referenceCode,
          prevStatus,
          nextStatus,
        }
      );

      if (db.settings.supabaseSyncEnabled) {
        await syncQuotationToSupabase(quote);
        await syncProcessLogToSupabase(log);
      }

      res.json({ quotation: quote });
    }
  );

  app.post(
    '/api/admin/promos',
    requireRole(['admin', 'super_admin']),
    (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const rawCode = sanitizeText(req.body?.code, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const label = sanitizeText(req.body?.label, 60);
      const discountPercent = Number(req.body?.discountPercent);

      if (!rawCode || rawCode.length < 3) {
        res.status(400).json({ error: 'Promo code must be at least 3 alphanumeric characters.' });
        return;
      }
      if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 60) {
        res.status(400).json({ error: 'Discount must be between 1% and 60%.' });
        return;
      }
      if (db.promoCodes.some((p) => p.code.toUpperCase() === rawCode)) {
        res.status(409).json({ error: 'That promo code already exists.' });
        return;
      }

      const promo: PromoCode = {
        id: `promo-${crypto.randomUUID().slice(0, 8)}`,
        code: rawCode,
        discountPercent: Math.round(discountPercent),
        label: label || `${Math.round(discountPercent)}% Discount`,
        active: true,
      };

      db.promoCodes = [promo, ...db.promoCodes];
      saveAllData();
      appendProcessLog(
        'SETTINGS_UPDATED',
        req.authRole || 'admin',
        'OK',
        `Created promo code ${promo.code} (${promo.discountPercent}% off).`
      );
      res.status(201).json({ promo });
    }
  );

  app.patch(
    '/api/admin/promos/:id',
    requireRole(['admin', 'super_admin']),
    (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const id = sanitizeText(req.params.id, 60);
      const promo = db.promoCodes.find((p) => p.id === id);
      if (!promo) {
        res.status(404).json({ error: 'Promo code not found.' });
        return;
      }
      if (typeof req.body?.active === 'boolean') {
        promo.active = req.body.active;
      }
      saveAllData();
      appendProcessLog(
        'SETTINGS_UPDATED',
        req.authRole || 'admin',
        'OK',
        `${promo.active ? 'Activated' : 'Paused'} promo code ${promo.code}.`
      );
      res.json({ promo });
    }
  );

  app.delete(
    '/api/admin/promos/:id',
    requireRole(['admin', 'super_admin']),
    (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const id = sanitizeText(req.params.id, 60);
      const target = db.promoCodes.find((p) => p.id === id);
      if (!target) {
        res.status(404).json({ error: 'Promo code not found.' });
        return;
      }
      db.promoCodes = db.promoCodes.filter((p) => p.id !== id);
      saveAllData();
      appendProcessLog(
        'SETTINGS_UPDATED',
        req.authRole || 'admin',
        'WARN',
        `Deleted promo code ${target.code}.`
      );
      res.json({ ok: true });
    }
  );

  // Super Admin routes: Website maintenance, backend processes, fleet catalog, settings, DB & security
  app.get('/api/super-admin/overview', requireRole(['super_admin']), (_req, res) => {
    const db = getDatabaseSnapshot();
    res.json({
      vehicles: db.vehicles,
      settings: db.settings,
      processLogs: db.processLogs,
      authStatus: getAuthStatus(),
      supabaseStatus: getSupabaseStatus(db.settings.supabaseSyncEnabled),
      supabaseSchemaSql: SUPABASE_SCHEMA_SQL,
    });
  });

  app.post(
    '/api/super-admin/health-check',
    requireRole(['super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const available = db.vehicles.filter((v) => v.status === 'Available').length;
      const log = appendProcessLog(
        'HEALTH_CHECK',
        req.authRole || 'super_admin',
        'OK',
        `System maintenance check passed: ${db.vehicles.length} fleet units (${available} available), ${db.quotations.length} quotations persisted.`,
        {
          fleetTotal: db.vehicles.length,
          fleetAvailable: available,
          quotationsTotal: db.quotations.length,
        }
      );
      if (db.settings.supabaseSyncEnabled) {
        await syncProcessLogToSupabase(log);
      }
      res.json({ ok: true, log });
    }
  );

  app.post(
    '/api/super-admin/vehicles',
    requireRole(['super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const name = sanitizeText(req.body?.name, 80);
      const tier = req.body?.tier as VehicleTier;
      const categoryLabel = sanitizeText(req.body?.categoryLabel, 60);
      const dailyRate = Number(req.body?.dailyRate);
      const seats = Number(req.body?.seats);
      const luggage = Number(req.body?.luggage);
      const transmission = req.body?.transmission === 'Manual' ? 'Manual' : 'Automatic';
      const fuelType =
        req.body?.fuelType === 'Diesel' || req.body?.fuelType === 'Hybrid'
          ? req.body.fuelType
          : 'Petrol';
      const status: VehicleStatus = VALID_VEHICLE_STATUSES.includes(req.body?.status)
        ? req.body.status
        : 'Available';
      const highlights: string[] = Array.isArray(req.body?.highlights)
        ? req.body.highlights
            .filter((h: unknown): h is string => typeof h === 'string')
            .map((h: string) => h.trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 4)
        : [];

      if (!name || !VALID_TIERS.includes(tier)) {
        res.status(400).json({ error: 'Valid vehicle name and tier are required.' });
        return;
      }
      if (!Number.isFinite(dailyRate) || dailyRate <= 0 || dailyRate > 1000000) {
        res.status(400).json({ error: 'Daily rate must be a positive number.' });
        return;
      }

      const vehicle: Vehicle = {
        id: `veh-${crypto.randomUUID().slice(0, 8)}`,
        name,
        tier,
        categoryLabel: categoryLabel || `${tier} Class`,
        dailyRate: Math.round(dailyRate * 100) / 100,
        seats: Number.isFinite(seats) && seats >= 2 && seats <= 14 ? Math.floor(seats) : 5,
        transmission,
        fuelType,
        luggage: Number.isFinite(luggage) && luggage >= 1 && luggage <= 12 ? Math.floor(luggage) : 3,
        status,
        imagePath: null,
        highlights: highlights.length > 0 ? highlights : [`${tier} tier daily hire`, 'Comprehensive cover'],
      };

      db.vehicles = [...db.vehicles, vehicle];
      saveAllData();

      const log = appendProcessLog(
        'FLEET_UPDATED',
        req.authRole || 'super_admin',
        'OK',
        `Added ${vehicle.name} (${vehicle.tier}) at ${db.settings.currency} ${vehicle.dailyRate}/day.`,
        { vehicleId: vehicle.id, dailyRate: vehicle.dailyRate }
      );

      if (db.settings.supabaseSyncEnabled) {
        await syncVehicleToSupabase(vehicle);
        await syncProcessLogToSupabase(log);
      }

      res.status(201).json({ vehicle });
    }
  );

  app.put(
    '/api/super-admin/vehicles/:id',
    requireRole(['super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const id = sanitizeText(req.params.id, 60);
      const idx = db.vehicles.findIndex((v) => v.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Vehicle not found.' });
        return;
      }

      const current = db.vehicles[idx];
      const name = sanitizeText(req.body?.name, 80) || current.name;
      const tier = VALID_TIERS.includes(req.body?.tier) ? req.body.tier : current.tier;
      const categoryLabel = sanitizeText(req.body?.categoryLabel, 60) || current.categoryLabel;
      const dailyRateRaw = Number(req.body?.dailyRate);
      const dailyRate =
        Number.isFinite(dailyRateRaw) && dailyRateRaw > 0 && dailyRateRaw <= 1000000
          ? Math.round(dailyRateRaw * 100) / 100
          : current.dailyRate;
      const seatsRaw = Number(req.body?.seats);
      const seats =
        Number.isFinite(seatsRaw) && seatsRaw >= 2 && seatsRaw <= 14
          ? Math.floor(seatsRaw)
          : current.seats;
      const luggageRaw = Number(req.body?.luggage);
      const luggage =
        Number.isFinite(luggageRaw) && luggageRaw >= 1 && luggageRaw <= 12
          ? Math.floor(luggageRaw)
          : current.luggage;
      const transmission =
        req.body?.transmission === 'Manual' || req.body?.transmission === 'Automatic'
          ? req.body.transmission
          : current.transmission;
      const fuelType =
        req.body?.fuelType === 'Petrol' ||
        req.body?.fuelType === 'Diesel' ||
        req.body?.fuelType === 'Hybrid'
          ? req.body.fuelType
          : current.fuelType;
      const status = VALID_VEHICLE_STATUSES.includes(req.body?.status)
        ? req.body.status
        : current.status;
      const highlights = Array.isArray(req.body?.highlights)
        ? req.body.highlights
            .filter((h: unknown): h is string => typeof h === 'string')
            .map((h: string) => h.trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 4)
        : current.highlights;

      const updated: Vehicle = {
        ...current,
        name,
        tier,
        categoryLabel,
        dailyRate,
        seats,
        luggage,
        transmission,
        fuelType,
        status,
        highlights,
      };

      db.vehicles[idx] = updated;
      saveAllData();

      const log = appendProcessLog(
        'FLEET_UPDATED',
        req.authRole || 'super_admin',
        'OK',
        `Updated ${updated.name} (${updated.tier}) — ${db.settings.currency} ${updated.dailyRate}/day (${updated.status}).`,
        { vehicleId: updated.id, dailyRate: updated.dailyRate }
      );

      if (db.settings.supabaseSyncEnabled) {
        await syncVehicleToSupabase(updated);
        await syncProcessLogToSupabase(log);
      }

      res.json({ vehicle: updated });
    }
  );

  app.delete(
    '/api/super-admin/vehicles/:id',
    requireRole(['super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const id = sanitizeText(req.params.id, 60);
      const target = db.vehicles.find((v) => v.id === id);
      if (!target) {
        res.status(404).json({ error: 'Vehicle not found.' });
        return;
      }

      db.vehicles = db.vehicles.filter((v) => v.id !== id);
      saveAllData();

      const log = appendProcessLog(
        'FLEET_UPDATED',
        req.authRole || 'super_admin',
        'WARN',
        `Removed ${target.name} (${target.tier}) from active fleet catalog.`,
        { vehicleId: id }
      );

      if (db.settings.supabaseSyncEnabled) {
        await deleteVehicleFromSupabase(id);
        await syncProcessLogToSupabase(log);
      }

      res.json({ ok: true });
    }
  );

  app.put(
    '/api/super-admin/settings',
    requireRole(['super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const incoming = req.body as Partial<SiteSettings>;
      const whatsappDigits =
        typeof incoming.whatsappNumber === 'string'
          ? incoming.whatsappNumber.replace(/[^\d]/g, '').slice(0, 18)
          : db.settings.whatsappNumber;

      if (!whatsappDigits || whatsappDigits.length < 7) {
        res.status(400).json({ error: 'WhatsApp number must contain at least 7 digits.' });
        return;
      }

      const numOr = (val: unknown, fallback: number, min = 0, max = 1000000) => {
        const n = Number(val);
        if (!Number.isFinite(n) || n < min || n > max) return fallback;
        return Math.round(n * 100) / 100;
      };

      const nextSettings: SiteSettings = {
        companyName: sanitizeText(incoming.companyName, 80) || db.settings.companyName,
        whatsappNumber: whatsappDigits,
        supportEmail: sanitizeText(incoming.supportEmail, 100) || db.settings.supportEmail,
        currency: VALID_CURRENCIES.includes(incoming.currency as CurrencyCode)
          ? (incoming.currency as CurrencyCode)
          : db.settings.currency,
        chauffeurDailyFee: numOr(incoming.chauffeurDailyFee, db.settings.chauffeurDailyFee),
        airportTransferFee: numOr(incoming.airportTransferFee, db.settings.airportTransferFee),
        upcountryPermitFee: numOr(incoming.upcountryPermitFee, db.settings.upcountryPermitFee),
        childSeatFee: numOr(incoming.childSeatFee, db.settings.childSeatFee),
        multiDayDiscountThreshold: Math.floor(
          numOr(incoming.multiDayDiscountThreshold, db.settings.multiDayDiscountThreshold, 2, 90)
        ),
        multiDayDiscountPercent: numOr(
          incoming.multiDayDiscountPercent,
          db.settings.multiDayDiscountPercent,
          0,
          60
        ),
        enableChauffeurOption:
          typeof incoming.enableChauffeurOption === 'boolean'
            ? incoming.enableChauffeurOption
            : db.settings.enableChauffeurOption,
        enableMultiDayDiscount:
          typeof incoming.enableMultiDayDiscount === 'boolean'
            ? incoming.enableMultiDayDiscount
            : db.settings.enableMultiDayDiscount,
        enableAddOns:
          typeof incoming.enableAddOns === 'boolean'
            ? incoming.enableAddOns
            : db.settings.enableAddOns,
        enablePromoCodes:
          typeof incoming.enablePromoCodes === 'boolean'
            ? incoming.enablePromoCodes
            : db.settings.enablePromoCodes,
        depositPercent: Math.round(
          numOr(incoming.depositPercent, db.settings.depositPercent, 0, 100)
        ),
        paymentLinkUrl:
          typeof incoming.paymentLinkUrl === 'string'
            ? sanitizeHttpUrl(incoming.paymentLinkUrl)
            : db.settings.paymentLinkUrl,
        paymentInstructions:
          sanitizeText(incoming.paymentInstructions, 300) || db.settings.paymentInstructions,
        maintenanceMode:
          typeof incoming.maintenanceMode === 'boolean'
            ? incoming.maintenanceMode
            : db.settings.maintenanceMode,
        supabaseSyncEnabled:
          typeof incoming.supabaseSyncEnabled === 'boolean'
            ? incoming.supabaseSyncEnabled
            : db.settings.supabaseSyncEnabled,
        quoteTermsNote:
          sanitizeText(incoming.quoteTermsNote, 400) || db.settings.quoteTermsNote,
      };

      db.settings = nextSettings;
      saveAllData();

      const log = appendProcessLog(
        'SETTINGS_UPDATED',
        req.authRole || 'super_admin',
        'OK',
        `Developer configuration updated (Currency: ${nextSettings.currency}, WhatsApp: +${nextSettings.whatsappNumber}).`
      );

      if (nextSettings.supabaseSyncEnabled) {
        await syncSettingsToSupabase(nextSettings);
        await syncProcessLogToSupabase(log);
      }

      res.json({
        settings: nextSettings,
        supabaseStatus: getSupabaseStatus(nextSettings.supabaseSyncEnabled),
      });
    }
  );

  app.post(
    '/api/super-admin/passcode',
    requireRole(['super_admin']),
    (req: AuthenticatedRequest, res) => {
      const targetRole = req.body?.targetRole as AuthRole;
      const newPasscode =
        typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

      if (targetRole !== 'admin' && targetRole !== 'super_admin') {
        res.status(400).json({ error: 'Invalid target role.' });
        return;
      }
      if (newPasscode.length < 6 || newPasscode.length > 64) {
        res.status(400).json({ error: 'Passcode must be between 6 and 64 characters.' });
        return;
      }

      const result = updateClaimedPasscode(targetRole, newPasscode);
      if (!result.ok) {
        res.status(409).json({ error: result.reason });
        return;
      }

      appendProcessLog(
        'AUTH_EVENT',
        req.authRole || 'super_admin',
        'OK',
        `Updated claimed ${targetRole === 'super_admin' ? 'Super Admin' : 'Admin'} passcode.`
      );
      res.json({ ok: true, authStatus: getAuthStatus() });
    }
  );

  app.post(
    '/api/super-admin/test-supabase',
    requireRole(['super_admin']),
    async (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      const result = await testSupabaseConnection();
      appendProcessLog(
        'SUPABASE_SYNC',
        req.authRole || 'super_admin',
        result.ok ? 'OK' : 'WARN',
        result.message
      );
      res.json({
        ...result,
        supabaseStatus: getSupabaseStatus(db.settings.supabaseSyncEnabled),
      });
    }
  );

  app.post(
    '/api/super-admin/clear-logs',
    requireRole(['super_admin']),
    (req: AuthenticatedRequest, res) => {
      const db = getDatabaseSnapshot();
      db.processLogs = [];
      saveAllData();
      const log = appendProcessLog(
        'HEALTH_CHECK',
        req.authRole || 'super_admin',
        'OK',
        'Process log history cleared by Super Admin.'
      );
      res.json({ ok: true, processLogs: [log] });
    }
  );

  app.get('/api/super-admin/export', requireRole(['super_admin']), (_req, res) => {
    const db = getDatabaseSnapshot();
    res.json({
      exportedAt: new Date().toISOString(),
      vehicles: db.vehicles,
      quotations: db.quotations,
      settings: db.settings,
      processLogs: db.processLogs,
    });
  });

  // Vite dev middleware or static production serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*path}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Kestrel Fleet & Hire server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
