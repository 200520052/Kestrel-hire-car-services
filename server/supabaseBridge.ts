import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ProcessLog, Quotation, SiteSettings, SupabaseStatus, Vehicle } from '../src/types.ts';

function getServerSupabaseClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function getSupabaseStatus(syncEnabled: boolean): SupabaseStatus {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const configured = Boolean(url && key);
  let urlPreview: string | null = null;
  if (url) {
    try {
      const parsed = new URL(url);
      urlPreview = parsed.host;
    } catch {
      urlPreview = 'Invalid URL format';
    }
  }
  return {
    configured,
    syncEnabled,
    urlPreview,
  };
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const client = getServerSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message:
        'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not configured in server environment secrets yet. Local persistence remains active.',
    };
  }
  try {
    const { error } = await client.from('fleet_vehicles').select('id').limit(1);
    if (error) {
      return {
        ok: false,
        message: `Connected to Supabase host, but query returned: ${error.message}. Run the SQL schema below in your Supabase SQL Editor.`,
      };
    }
    return {
      ok: true,
      message: 'Supabase connection verified and fleet_vehicles table is reachable.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unknown Supabase connection error.',
    };
  }
}

export async function syncVehicleToSupabase(vehicle: Vehicle): Promise<string | null> {
  const client = getServerSupabaseClient();
  if (!client) return null;
  try {
    const { error } = await client.from('fleet_vehicles').upsert({
      id: vehicle.id,
      name: vehicle.name,
      tier: vehicle.tier,
      category_label: vehicle.categoryLabel,
      daily_rate: vehicle.dailyRate,
      seats: vehicle.seats,
      transmission: vehicle.transmission,
      fuel_type: vehicle.fuelType,
      luggage: vehicle.luggage,
      status: vehicle.status,
      image_path: vehicle.imagePath,
      highlights: vehicle.highlights,
    });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Supabase vehicle sync failed';
  }
}

export async function deleteVehicleFromSupabase(vehicleId: string): Promise<string | null> {
  const client = getServerSupabaseClient();
  if (!client) return null;
  try {
    const { error } = await client.from('fleet_vehicles').delete().eq('id', vehicleId);
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Supabase vehicle delete failed';
  }
}

export async function syncQuotationToSupabase(quotation: Quotation): Promise<string | null> {
  const client = getServerSupabaseClient();
  if (!client) return null;
  try {
    const { error } = await client.from('quotations').upsert({
      id: quotation.id,
      reference_code: quotation.referenceCode,
      vehicle_id: quotation.vehicleId,
      vehicle_name: quotation.vehicleName,
      vehicle_tier: quotation.vehicleTier,
      daily_rate: quotation.dailyRate,
      pickup_date: quotation.pickupDate,
      return_date: quotation.returnDate,
      days: quotation.days,
      service_mode: quotation.serviceMode,
      chauffeur_fee_total: quotation.chauffeurFeeTotal,
      add_ons: quotation.addOns,
      add_ons_total: quotation.addOnsTotal,
      discount_amount: quotation.discountAmount,
      promo_code: quotation.promoCode,
      promo_discount_amount: quotation.promoDiscountAmount,
      total_amount: quotation.totalAmount,
      deposit_amount: quotation.depositAmount,
      currency: quotation.currency,
      client_name: quotation.clientName,
      client_phone: quotation.clientPhone,
      client_email: quotation.clientEmail,
      pickup_location: quotation.pickupLocation,
      notes: quotation.notes,
      status: quotation.status,
      whatsapp_dispatched: quotation.whatsappDispatched,
      created_at: quotation.createdAt,
      updated_at: quotation.updatedAt,
    });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Supabase quotation sync failed';
  }
}

export async function syncProcessLogToSupabase(log: ProcessLog): Promise<string | null> {
  const client = getServerSupabaseClient();
  if (!client) return null;
  try {
    const { error } = await client.from('process_logs').upsert({
      id: log.id,
      timestamp: log.timestamp,
      event_type: log.eventType,
      actor: log.actor,
      status: log.status,
      message: log.message,
      meta: log.meta ?? {},
    });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Supabase log sync failed';
  }
}

export async function syncSettingsToSupabase(settings: SiteSettings): Promise<string | null> {
  const client = getServerSupabaseClient();
  if (!client) return null;
  try {
    const { error } = await client.from('site_settings').upsert({
      id: 'default',
      payload: settings,
      updated_at: new Date().toISOString(),
    });
    return error ? error.message : null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Supabase settings sync failed';
  }
}

export const SUPABASE_SCHEMA_SQL = `-- Run this in your Supabase SQL Editor to mirror fleet, quotes, logs & settings
create table if not exists public.fleet_vehicles (
  id text primary key,
  name text not null,
  tier text not null,
  category_label text not null,
  daily_rate numeric not null,
  seats integer not null,
  transmission text not null,
  fuel_type text not null,
  luggage integer not null,
  status text not null,
  image_path text,
  highlights jsonb not null default '[]'::jsonb
);

create table if not exists public.quotations (
  id text primary key,
  reference_code text not null,
  vehicle_id text not null,
  vehicle_name text not null,
  vehicle_tier text not null,
  daily_rate numeric not null,
  pickup_date text not null,
  return_date text not null,
  days integer not null,
  service_mode text not null,
  chauffeur_fee_total numeric not null default 0,
  add_ons jsonb not null default '[]'::jsonb,
  add_ons_total numeric not null default 0,
  discount_amount numeric not null default 0,
  promo_code text,
  promo_discount_amount numeric not null default 0,
  total_amount numeric not null,
  deposit_amount numeric not null default 0,
  currency text not null,
  client_name text not null,
  client_phone text not null,
  client_email text default '',
  pickup_location text default '',
  notes text default '',
  status text not null,
  whatsapp_dispatched boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.process_logs (
  id text primary key,
  timestamp timestamptz not null default now(),
  event_type text not null,
  actor text not null,
  status text not null,
  message text not null,
  meta jsonb not null default '{}'::jsonb
);

create table if not exists public.site_settings (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);`;
