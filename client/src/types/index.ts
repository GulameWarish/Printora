export type ColorMode = 'BW' | 'COLOR';
export type PaperSize = 'A4' | 'A3' | 'LETTER' | 'LEGAL';
export type SideMode = 'SINGLE' | 'DOUBLE';
export type OrientationMode = 'PORTRAIT' | 'LANDSCAPE' | 'AUTO';
export type FitMode = 'FIT' | 'ACTUAL';
export type PageSelectionType = 'ALL' | 'CUSTOM';
export type OrderStatus = 'DRAFT' | 'PENDING_PAYMENT' | 'CASH_PENDING' | 'PAID' | 'SENDING_TO_PRINTER' | 'PRINTING' | 'COMPLETED' | 'FAILED' | 'PRINTER_OFFLINE' | 'CANCELLED';
export type PaymentMethod = 'UPI' | 'CASH' | 'SIMULATED';

export interface UploadedFileItem {
  fileId: string;
  originalName: string;
  filename: string;
  storagePath: string;
  fileSize: number;
  mimeType: string;
  pageCount: number;
  orientation: 'PORTRAIT' | 'LANDSCAPE';
  paperSizeGuess: 'A4' | 'A3' | 'LETTER' | 'LEGAL' | 'CUSTOM';
  copies: number;
  colorMode: ColorMode;
  paperSize: PaperSize;
  sideMode: SideMode;
  orientationSetting: OrientationMode;
  fitMode: FitMode;
  pageSelectionType: PageSelectionType;
  selectedPages: string;
}

export interface PriceBreakdownItem {
  effectivePages: number;
  copies: number;
  totalPrintedPages: number;
  sheetsNeeded: number;
  ratePerPage: number;
  colorMultiplier: number;
  fileTotal: number;
}

export interface PriceResult {
  fileBreakdowns: PriceBreakdownItem[];
  subtotal: number;
  serviceCharge: number;
  totalAmount: number;
  totalSheets: number;
  totalPrintedPages: number;
}

export interface ShopInfo {
  id: string;
  name: string;
  tagline?: string;
  address?: string;
  phone?: string;
  upi_id?: string;
  upi_name?: string;
}

export interface PriceSettings {
  a4_bw_price: number;
  a4_color_price: number;
  a3_bw_price: number;
  a3_color_price: number;
  letter_bw_price: number;
  letter_color_price: number;
  legal_bw_price: number;
  legal_color_price: number;
  duplex_price_per_side: number;
  service_charge: number;
  minimum_order_amount: number;
  file_retention_hours: number;
  auto_delete_on_complete: number;
}

export interface PrinterItem {
  id: string;
  name: string;
  display_name: string;
  isDefault: boolean;
  isColor: boolean;
  supportedSizes: string[];
  status: 'ONLINE' | 'OFFLINE' | 'ERROR';
  driver_name?: string;
  port_name?: string;
  last_seen?: string;
}

export interface OrderRecord {
  id: string;
  session_id: string;
  shop_id: string;
  customer_name: string;
  customer_phone: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: 'UNPAID' | 'CASH_PENDING' | 'PAID' | 'REFUNDED';
  payment_ref?: string;
  payment_confirmed_at?: string;
  payment_confirmed_by?: string;
  total_pages: number;
  total_sheets: number;
  total_copies: number;
  subtotal: number;
  service_charge: number;
  total_amount: number;
  notes?: string;
  created_at: string;
  updated_at: string;
  file_count?: number;
  print_job_status?: string;
}
