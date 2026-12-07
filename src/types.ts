export type VehicleTier = 'Saloon' | 'SUV' | 'Executive';

export type VehicleStatus = 'Available' | 'Booked' | 'Maintenance';

export interface Vehicle {
  id: string;
  name: string;
  tier: VehicleTier;
  categoryLabel: string;
  dailyRate: number;
  seats: number;
  transmission: 'Automatic' | 'Manual';
  fuelType: 'Petrol' | 'Diesel' | 'Hybrid';
  luggage: number;
  status: VehicleStatus;
  imagePath: string | null;
  highlights: string[];
}

export type QuotationStatus =
  | 'Pending'
  | 'WhatsApp Sent'
  | 'Confirmed'
  | 'Completed'
  | 'Cancelled';

export type ServiceMode = 'Self-Drive' | 'Chauffeur-Driven';

export interface PromoCode {
  id: string;
  code: string;
  discountPercent: number;
  label: string;
  active: boolean;
}

export interface BookedDateRange {
  pickupDate: string;
  returnDate: string;
}

export interface Quotation {
  id: string;
  referenceCode: string;
  vehicleId: string;
  vehicleName: string;
  vehicleTier: string;
  dailyRate: number;
  pickupDate: string;
  returnDate: string;
  days: number;
  serviceMode: ServiceMode;
  chauffeurFeeTotal: number;
  addOns: string[];
  addOnsTotal: number;
  discountAmount: number;
  promoCode: string | null;
  promoDiscountAmount: number;
  totalAmount: number;
  depositAmount: number;
  currency: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  pickupLocation: string;
  notes: string;
  status: QuotationStatus;
  whatsappDispatched: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ProcessEventType =
  | 'QUOTE_CREATED'
  | 'WHATSAPP_DISPATCHED'
  | 'QUOTE_STATUS_UPDATED'
  | 'FLEET_UPDATED'
  | 'SETTINGS_UPDATED'
  | 'AUTH_EVENT'
  | 'HEALTH_CHECK'
  | 'SUPABASE_SYNC';

export interface ProcessLog {
  id: string;
  timestamp: string;
  eventType: ProcessEventType;
  actor: string;
  status: 'OK' | 'WARN' | 'ERROR';
  message: string;
  meta?: Record<string, string | number | boolean>;
}

export type CurrencyCode = 'USD' | 'KES' | 'GBP' | 'EUR';

export interface SiteSettings {
  companyName: string;
  whatsappNumber: string;
  supportEmail: string;
  currency: CurrencyCode;
  chauffeurDailyFee: number;
  airportTransferFee: number;
  upcountryPermitFee: number;
  childSeatFee: number;
  multiDayDiscountThreshold: number;
  multiDayDiscountPercent: number;
  enableChauffeurOption: boolean;
  enableMultiDayDiscount: boolean;
  enableAddOns: boolean;
  enablePromoCodes: boolean;
  depositPercent: number;
  paymentLinkUrl: string;
  paymentInstructions: string;
  maintenanceMode: boolean;
  supabaseSyncEnabled: boolean;
  quoteTermsNote: string;
}

export type AuthRole = 'admin' | 'super_admin';

export interface AuthStatus {
  adminConfigured: boolean;
  superAdminConfigured: boolean;
  adminUsesEnv: boolean;
  superAdminUsesEnv: boolean;
}

export interface SupabaseStatus {
  configured: boolean;
  syncEnabled: boolean;
  urlPreview: string | null;
}

export interface PublicBootstrapPayload {
  vehicles: Vehicle[];
  settings: SiteSettings;
  bookedRanges: Record<string, BookedDateRange[]>;
}

export interface VehiclePerformance {
  vehicleId: string;
  vehicleName: string;
  tier: string;
  dailyRate: number;
  status: VehicleStatus;
  quotesCount: number;
  confirmedCount: number;
  revenue: number;
}

export interface TierSummary {
  tier: string;
  vehicleCount: number;
  quotesCount: number;
  confirmedCount: number;
  revenue: number;
}

export interface AdminOverviewPayload {
  quotations: Quotation[];
  vehicles: Vehicle[];
  promoCodes: PromoCode[];
  settings: SiteSettings;
  vehiclePerformance: VehiclePerformance[];
  tierSummary: TierSummary[];
  stats: {
    totalQuotations: number;
    pendingQuotations: number;
    confirmedQuotations: number;
    cancelledQuotations: number;
    whatsappDispatchedCount: number;
    whatsappDispatchRate: number;
    conversionRate: number;
    availableVehicles: number;
    totalVehicles: number;
    confirmedRevenue: number;
    estimatedPipelineValue: number;
  };
}
