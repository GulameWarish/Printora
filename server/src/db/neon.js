import pg from 'pg';
import bcrypt from 'bcryptjs';

const { Pool } = pg;

let neonPool = null;

export function getNeonPool() {
  if (!process.env.DATABASE_URL) return null;
  if (!neonPool) {
    neonPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    });
  }
  return neonPool;
}

/**
 * Initializes all Printora tables in Neon PostgreSQL and seeds initial shop/admin/pricing.
 */
export async function initNeonDatabase() {
  const pool = getNeonPool();
  if (!pool) return { connected: false, reason: 'DATABASE_URL not set' };

  const schemaSql = `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shops (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tagline TEXT,
      address TEXT,
      phone TEXT,
      upi_id TEXT NOT NULL,
      upi_name TEXT NOT NULL,
      api_key TEXT NOT NULL,
      thermal_printer_name TEXT,
      enable_thermal_slip INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS price_settings (
      id TEXT PRIMARY KEY,
      a4_bw_price REAL NOT NULL DEFAULT 2.0,
      a4_color_price REAL NOT NULL DEFAULT 10.0,
      a3_bw_price REAL NOT NULL DEFAULT 5.0,
      a3_color_price REAL NOT NULL DEFAULT 20.0,
      letter_bw_price REAL NOT NULL DEFAULT 2.0,
      letter_color_price REAL NOT NULL DEFAULT 10.0,
      legal_bw_price REAL NOT NULL DEFAULT 3.0,
      legal_color_price REAL NOT NULL DEFAULT 12.0,
      duplex_price_per_side REAL NOT NULL DEFAULT 1.5,
      service_charge REAL NOT NULL DEFAULT 0.0,
      minimum_order_amount REAL NOT NULL DEFAULT 2.0,
      file_retention_hours INTEGER NOT NULL DEFAULT 24,
      auto_delete_on_complete INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      shop_id TEXT NOT NULL REFERENCES shops(id),
      customer_name TEXT,
      customer_phone TEXT,
      token_number TEXT,
      pickup_pin TEXT,
      collected_at TEXT,
      customer_upi_id TEXT,
      refund_requested_at TEXT,
      refunded_at TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      payment_method TEXT,
      payment_status TEXT NOT NULL DEFAULT 'UNPAID',
      payment_ref TEXT,
      payment_confirmed_at TEXT,
      payment_confirmed_by TEXT,
      total_pages INTEGER NOT NULL DEFAULT 0,
      total_sheets INTEGER NOT NULL DEFAULT 0,
      total_copies INTEGER NOT NULL DEFAULT 1,
      subtotal REAL NOT NULL DEFAULT 0.0,
      service_charge REAL NOT NULL DEFAULT 0.0,
      total_amount REAL NOT NULL DEFAULT 0.0,
      notes TEXT,
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_files (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      page_dimensions TEXT,
      orientation_detected TEXT DEFAULT 'portrait',
      page_selection_type TEXT NOT NULL DEFAULT 'ALL',
      selected_pages TEXT DEFAULT 'all',
      resolved_page_numbers TEXT DEFAULT '[]',
      copies INTEGER NOT NULL DEFAULT 1,
      color_mode TEXT NOT NULL DEFAULT 'BW',
      paper_size TEXT NOT NULL DEFAULT 'A4',
      side_mode TEXT NOT NULL DEFAULT 'SINGLE',
      orientation TEXT NOT NULL DEFAULT 'PORTRAIT',
      fit_mode TEXT NOT NULL DEFAULT 'FIT',
      calculated_price REAL NOT NULL DEFAULT 0.0,
      processed_pdf_path TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cash_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      expected_amount REAL NOT NULL,
      received_amount REAL NOT NULL,
      change_returned REAL NOT NULL DEFAULT 0.0,
      photo_path TEXT,
      ocr_notes TEXT,
      confirmed_by_user_id TEXT,
      confirmed_by_name TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS printers (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_color INTEGER NOT NULL DEFAULT 0,
      supported_sizes TEXT NOT NULL DEFAULT '["A4"]',
      status TEXT NOT NULL DEFAULT 'ONLINE',
      driver_name TEXT,
      port_name TEXT,
      last_seen TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS print_jobs (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      printer_id TEXT,
      printer_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'QUEUED',
      attempts INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      dispatched_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      details TEXT,
      order_id TEXT,
      ip_address TEXT,
      user_id TEXT,
      created_at TEXT NOT NULL
    );
  `;

  await pool.query(schemaSql);

  // Seed admin user if empty
  const userRes = await pool.query('SELECT id FROM users LIMIT 1');
  if (userRes.rows.length === 0) {
    const adminUsername = process.env.ADMIN_USERNAME || 'admin';
    const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
    const hash = bcrypt.hashSync(adminPassword, bcrypt.genSaltSync(12));
    await pool.query(
      'INSERT INTO users (id, username, password_hash, full_name, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      ['usr_admin_01', adminUsername, hash, 'Shop Owner / Admin', 'admin', new Date().toISOString()]
    );
    console.log(`[Neon DB] Initial admin seeded: ${adminUsername}`);
  }

  // Seed shop if empty
  const shopRes = await pool.query('SELECT id FROM shops LIMIT 1');
  if (shopRes.rows.length === 0) {
    await pool.query(
      'INSERT INTO shops (id, name, tagline, address, phone, upi_id, upi_name, api_key, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [
        'shop_cyberprint_main',
        'Print Wala Bhai MCA',
        'Fast, Secure, & High Quality Digital Printing',
        'Shop No. 4, College Main Road',
        '+91 9525532562',
        '9525532562@ybl',
        'Print Wala Bhai MCA',
        'agent_secret_key_8492019384729102',
        new Date().toISOString(),
      ]
    );
    console.log('[Neon DB] Default shop seeded: Print Wala Bhai MCA');
  }

  // Seed price settings if empty
  const priceRes = await pool.query('SELECT id FROM price_settings LIMIT 1');
  if (priceRes.rows.length === 0) {
    await pool.query(
      `INSERT INTO price_settings (
        id, a4_bw_price, a4_color_price, a3_bw_price, a3_color_price,
        letter_bw_price, letter_color_price, legal_bw_price, legal_color_price,
        duplex_price_per_side, service_charge, minimum_order_amount,
        file_retention_hours, auto_delete_on_complete, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      ['price_default', 2.0, 10.0, 5.0, 20.0, 2.0, 10.0, 3.0, 12.0, 1.5, 0.0, 2.0, 24, 0, new Date().toISOString()]
    );
    console.log('[Neon DB] Default price settings seeded');
  }

  return { connected: true };
}
