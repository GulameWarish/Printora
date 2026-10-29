import { db } from '../db/index.js';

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
}

export interface FilePrintConfig {
  resolvedPageCount: number;
  copies: number;
  colorMode: 'BW' | 'COLOR';
  paperSize: 'A4' | 'A3' | 'LETTER' | 'LEGAL';
  sideMode: 'SINGLE' | 'DOUBLE';
}

export interface FilePriceBreakdown {
  effectivePages: number;
  copies: number;
  totalPrintedPages: number;
  sheetsNeeded: number;
  ratePerPage: number;
  colorMultiplier: number;
  fileTotal: number;
}

export interface OrderPriceResult {
  fileBreakdowns: FilePriceBreakdown[];
  subtotal: number;
  serviceCharge: number;
  totalAmount: number;
  totalSheets: number;
  totalPrintedPages: number;
}

export function getCurrentPriceSettings(): PriceSettings {
  const row = db.prepare('SELECT * FROM price_settings LIMIT 1').get() as any;
  if (!row) {
    return {
      a4_bw_price: 2.0,
      a4_color_price: 10.0,
      a3_bw_price: 5.0,
      a3_color_price: 20.0,
      letter_bw_price: 2.0,
      letter_color_price: 10.0,
      legal_bw_price: 3.0,
      legal_color_price: 12.0,
      duplex_price_per_side: 1.5,
      service_charge: 0.0,
      minimum_order_amount: 2.0,
    };
  }
  return {
    a4_bw_price: Number(row.a4_bw_price),
    a4_color_price: Number(row.a4_color_price),
    a3_bw_price: Number(row.a3_bw_price),
    a3_color_price: Number(row.a3_color_price),
    letter_bw_price: Number(row.letter_bw_price),
    letter_color_price: Number(row.letter_color_price),
    legal_bw_price: Number(row.legal_bw_price),
    legal_color_price: Number(row.legal_color_price),
    duplex_price_per_side: Number(row.duplex_price_per_side),
    service_charge: Number(row.service_charge),
    minimum_order_amount: Number(row.minimum_order_amount),
  };
}

export function calculateOrderPrice(
  files: FilePrintConfig[],
  customSettings?: PriceSettings
): OrderPriceResult {
  const settings = customSettings || getCurrentPriceSettings();
  const fileBreakdowns: FilePriceBreakdown[] = [];
  let subtotal = 0;
  let totalSheets = 0;
  let totalPrintedPages = 0;

  for (const file of files) {
    const pages = Math.max(1, file.resolvedPageCount);
    const copies = Math.max(1, file.copies);
    const printedPagesForFile = pages * copies;
    totalPrintedPages += printedPagesForFile;

    // Determine base rate by paper size & color
    let baseRate = settings.a4_bw_price;
    if (file.paperSize === 'A3') {
      baseRate = file.colorMode === 'COLOR' ? settings.a3_color_price : settings.a3_bw_price;
    } else if (file.paperSize === 'LETTER') {
      baseRate = file.colorMode === 'COLOR' ? settings.letter_color_price : settings.letter_bw_price;
    } else if (file.paperSize === 'LEGAL') {
      baseRate = file.colorMode === 'COLOR' ? settings.legal_color_price : settings.legal_bw_price;
    } else {
      // Default A4
      baseRate = file.colorMode === 'COLOR' ? settings.a4_color_price : settings.a4_bw_price;
    }

    // Single vs Double side logic
    let sheetsPerCopy = pages;
    let ratePerPage = baseRate;

    if (file.sideMode === 'DOUBLE') {
      sheetsPerCopy = Math.ceil(pages / 2);
      // For double-sided B&W A4, rate per page might be discounted if configured
      if (file.colorMode === 'BW' && settings.duplex_price_per_side > 0) {
        ratePerPage = settings.duplex_price_per_side;
      }
    }

    const sheetsTotal = sheetsPerCopy * copies;
    totalSheets += sheetsTotal;

    const fileCost = pages * ratePerPage * copies;
    subtotal += fileCost;

    fileBreakdowns.push({
      effectivePages: pages,
      copies,
      totalPrintedPages: printedPagesForFile,
      sheetsNeeded: sheetsTotal,
      ratePerPage,
      colorMultiplier: file.colorMode === 'COLOR' ? baseRate : 1.0,
      fileTotal: Number(fileCost.toFixed(2)),
    });
  }

  // Apply service charge
  const serviceCharge = settings.service_charge || 0;
  let totalAmount = subtotal + serviceCharge;

  // Enforce minimum order amount
  if (totalAmount > 0 && totalAmount < settings.minimum_order_amount) {
    totalAmount = settings.minimum_order_amount;
  }

  return {
    fileBreakdowns,
    subtotal: Number(subtotal.toFixed(2)),
    serviceCharge: Number(serviceCharge.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
    totalSheets,
    totalPrintedPages,
  };
}
