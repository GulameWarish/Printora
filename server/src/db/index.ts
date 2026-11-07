import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';

const DB_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, 'cyberprint.db');
export const db = new Database(DB_PATH);

// Enable WAL mode & foreign keys for concurrency and integrity
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  const schema = `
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
      shop_id TEXT NOT NULL,
      customer_name TEXT,
      customer_phone TEXT,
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
      updated_at TEXT NOT NULL,
      FOREIGN KEY (shop_id) REFERENCES shops(id)
    );

    CREATE TABLE IF NOT EXISTS order_files (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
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
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cash_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE,
      expected_amount REAL NOT NULL,
      received_amount REAL NOT NULL,
      change_returned REAL NOT NULL DEFAULT 0.0,
      photo_path TEXT,
      ocr_notes TEXT,
      confirmed_by_user_id TEXT,
      confirmed_by_name TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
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
      order_id TEXT NOT NULL,
      printer_id TEXT,
      printer_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'QUEUED',
      attempts INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      dispatched_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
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

  db.exec(schema);

  // Seed the initial admin only when the database has no users.
  const userCheck = db.prepare('SELECT id FROM users WHERE username = ?').get(process.env.ADMIN_USERNAME || 'admin');
  if (!userCheck) {
    const adminUsername = process.env.ADMIN_USERNAME || 'admin';
    const adminPassword = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin123');
    if (!adminPassword) {
      throw new Error('Set ADMIN_PASSWORD in the server environment before initializing a production database.');
    }
    if (process.env.NODE_ENV === 'production' && adminPassword.length < 12) {
      throw new Error('ADMIN_PASSWORD must be at least 12 characters in production.');
    }

    const salt = bcrypt.genSaltSync(12);
    const hash = bcrypt.hashSync(adminPassword, salt);
    db.prepare(`
      INSERT INTO users (id, username, password_hash, full_name, role, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('usr_admin_01', adminUsername, hash, 'Shop Owner / Admin', 'admin', new Date().toISOString());
    console.log(`[DB] Initial admin created for username=${adminUsername}`);
  }

  // Seed default shop if not exists
  const shopCheck = db.prepare('SELECT id FROM shops LIMIT 1').get();
  if (!shopCheck) {
    db.prepare(`
      INSERT INTO shops (id, name, tagline, address, phone, upi_id, upi_name, api_key, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'shop_cyberprint_main',
      'SpeedPrint Cyber & Xerox Center',
      'Fast, Secure, & High Quality Digital Printing',
      'Shop No. 4, College Main Road, Opposite Gate #2',
      '+91 98765 43210',
      'speedprint@upi',
      'SpeedPrint Cyber Center',
      'agent_secret_key_8492019384729102',
      new Date().toISOString()
    );
    console.log('[DB] Default shop created: shop_cyberprint_main');
  }

  // Seed default pricing if not exists
  const priceCheck = db.prepare('SELECT id FROM price_settings LIMIT 1').get();
  if (!priceCheck) {
    db.prepare(`
      INSERT INTO price_settings (
        id, a4_bw_price, a4_color_price, a3_bw_price, a3_color_price,
        letter_bw_price, letter_color_price, legal_bw_price, legal_color_price,
        duplex_price_per_side, service_charge, minimum_order_amount,
        file_retention_hours, auto_delete_on_complete, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'price_default',
      2.0,   // A4 B&W
      10.0,  // A4 Color
      5.0,   // A3 B&W
      20.0,  // A3 Color
      2.0,   // Letter B&W
      10.0,  // Letter Color
      3.0,   // Legal B&W
      12.0,  // Legal Color
      1.5,   // Duplex side discount/rate
      0.0,   // Service charge
      2.0,   // Minimum order
      24,    // Retention 24h
      0,     // Auto delete on complete
      new Date().toISOString()
    );
    console.log('[DB] Default price settings initialized');
  }

  // Seed default printer (virtual / fallback)
  const printerCheck = db.prepare('SELECT id FROM printers LIMIT 1').get();
  if (!printerCheck) {
    db.prepare(`
      INSERT INTO printers (id, name, display_name, is_default, is_color, supported_sizes, status, driver_name, port_name, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'prn_pdf_default',
      'Microsoft Print to PDF',
      'Counter High-Speed Laser (PDF Virtual)',
      1,
      1,
      JSON.stringify(['A4', 'Letter', 'Legal', 'A3']),
      'ONLINE',
      'Microsoft Print To PDF',
      'PORTPROMPT:',
      new Date().toISOString()
    );
  }
}
