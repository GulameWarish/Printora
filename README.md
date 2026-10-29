# 🖨️ CyberPrint Auto-QR
### Cyber Café QR Document Upload & Automatic Printing Management System

A complete, production-grade, self-service printing management platform tailored specifically for Indian Cyber Cafés, Xerox centers, and college printing shops.

Customers physically scan a shop QR code from their mobile phone (Android, iPhone, Chrome, Safari - **no app install required**), upload documents, choose exact printing parameters (pages, copies, color, duplex, paper size), view real-time itemized pricing, pay via UPI QR or Counter Cash, and the shop laptop **automatically slices and prints the document without any manual operator hassle**.

---

## 🌟 Key Highlights & Core Features

- **Permanent Shop QR Code**:
  - Printable high-resolution A4 counter standee / poster with shop name, Hindi & English instructions, and unique shop identifier.
  - Generates instant order session when scanned by customer.
- **Mobile-First Customer Web App**:
  - Zero app installation; works seamlessly on Android, iOS, Chrome, Safari.
  - Multi-file or single file drag-and-drop, mobile file picker, and camera document scan.
  - PDF page count detection, orientation analysis, and dimension detection via `pdf-lib`.
  - Automatic Recommended Settings option (auto-sets paper size and orientation).
  - Bilingual UI with one-click switcher (**English & हिंदी**).
- **Exact Printing Customization**:
  - Number of copies (1, 2, 3, 5, 10 or custom quantity).
  - Page selection: "All Pages" or strict custom page ranges (e.g. `1-5`, `2,4,7`, `1-3,8-10`).
  - Strict client and server-side range validation (rejects invalid page numbers).
  - Color mode: Black & White vs Vibrant Color.
  - Paper sizes: A4, A3, Letter, Legal (stamps).
  - Single sided vs Double sided (Duplex / back-to-back).
  - Exact Page Slicing: If customer selects pages `3-7`, the engine slices **only** those pages for the physical printer.
- **Dynamic Real-Time Price Calculation**:
  - Transparent itemized price breakdown computed live.
  - Price is locked in the database upon order placement so future price adjustments never alter existing orders.
- **Indian Payment Workflows & Strict Fraud Protection**:
  - **UPI QR Payment**: NPCI-compliant dynamic UPI QR (`upi://pay?pa=...&am=...`) with Google Pay / PhonePe deep link.
  - **Pay by Cash at Counter**: Order enters `CASH_PENDING` status.
  - **CRITICAL BUSINESS RULE**: The printer **NEVER** prints an unpaid job! Printing is only released when online payment is verified or when the shopkeeper confirms cash.
- **Shop Operator Cash Photo Verification**:
  - Operator counter modal with cash received, automated change calculation, and laptop webcam / mobile camera photo capture of cash or receipt proof.
- **Windows Print Agent**:
  - Dedicated background desktop agent for the cyber café Windows laptop.
  - Auto-discovers Windows printers via PowerShell (`Get-CimInstance Win32_Printer`).
  - Slices target PDF pages and spools to physical hardware printer automatically.
  - Includes One-Click Windows Autostart installer (`install-autostart.bat`).
  - Virtual Print preview & simulation mode for offline testing.
- **Admin Dashboard & Analytics**:
  - Live queue table with real-time WebSocket status updates (`CASH_PENDING`, `PRINTING`, `COMPLETED`).
  - Configurable pricing for all paper sizes, duplex discounts, service handling charges, minimum order limits.
  - File retention cleanup worker (auto-purges expired documents after 24h/48h/7d).
  - Daily, weekly, and monthly sales reports with CSV export.

---

## 🏗️ System Architecture

```
   [ Customer Phone ]
   (Scans Standee QR)
           │
           ▼
[ Mobile Web App (React + Vite) ]
 (Upload -> Options -> Realtime Price)
           │
   ┌───────┴───────────────────────┐
   ▼                               ▼
[ UPI QR / Online ]       [ Cash at Counter ]
(NPCI Intent / Webhook)   (Operator Webcam Verification)
   │                               │
   └───────┬───────────────────────┘
           ▼
 [ Verified Payment Confirmation ]
           │
           ▼
 [ PDF Slicer & Job Queue Dispatcher ]
   (Extracts exact pages: e.g. 3-7)
           │
   ┌───────┴────────────────────────┐
   ▼                                ▼
[ WebSocket Notification ]    [ REST Job Polling ]
           │                                │
           └──────────────┬─────────────────┘
                          ▼
            [ Windows Laptop Print Agent ]
             (PowerShell / Windows Spooler)
                          │
                          ▼
             [ Physical Cyber Café Printer ]
```

---

## 📁 Repository Structure

```
CyberPrint-AutoQR/
├── server/                     # Backend API & WebSocket Server
│   ├── src/
│   │   ├── db/                 # SQLite WAL schema, tables & seed
│   │   ├── services/           # PDF analyzer, Slicer, Price calculator, UPI, Retention cleaner
│   │   ├── routes/             # /api/orders, /api/upload, /api/admin, /api/agent, /api/printers
│   │   ├── middleware/         # Admin JWT authentication
│   │   ├── test_workflow.ts    # End-to-end automated verification test suite
│   │   └── index.ts            # Master Express & Socket.IO server
│   ├── uploads/                # Secure customer documents storage
│   ├── cash_receipts/          # Operator cash verification photos
│   └── package.json
│
├── client/                     # Customer Mobile App & Admin Counter Dashboard
│   ├── src/
│   │   ├── components/         # Header, CameraCaptureModal, QR Generator
│   │   ├── pages/              # CustomerUpload, OrderTracking, AdminDashboard, AdminPricing, AdminPrinters, AdminQRPoster, AdminReports
│   │   ├── i18n.ts             # English & हिंदी (Hindi) translation dictionaries
│   │   └── App.tsx             # Master router
│   ├── dist/                   # Built production SPA (served directly by server)
│   └── package.json
│
├── print-agent/                # Windows Laptop Desktop Print Service
│   ├── src/
│   │   ├── printerDetector.ts  # Discovers Windows printers via PowerShell
│   │   ├── printSpooler.ts     # Spools documents to physical Windows printers
│   │   └── index.ts            # Socket.IO & polling print queue worker
│   ├── start-agent.bat         # One-click agent launcher
│   ├── install-autostart.bat   # Windows Startup registry installer
│   └── package.json
│
├── scripts/
│   └── start-all.bat           # Master one-click Cyber Café launcher
├── package.json
└── README.md
```

---

## 🚀 Quick Start Guide (Local Cyber Café Laptop)

### Prerequisites
- Windows 10 or 11
- Node.js v18+ or v22+
- Any connected Windows Printer (HP, Canon, Epson, Brother, or "Microsoft Print to PDF")

### Step 1: One-Click Master Launch
Simply double-click:
```bat
scripts\start-all.bat
```
This automatically:
1. Starts the CyberPrint Web Server on Port `5000`.
2. Starts the Windows Print Agent in the background.
3. Opens the Admin Counter Dashboard in your browser (`http://localhost:5000/#/admin`).

Default Admin Credentials:
- **Username**: `admin`
- **Password**: `admin123`

---

## 📱 Customer QR Code Printing Setup

1. Log in to the Admin Dashboard (`http://localhost:5000/#/admin`).
2. Click on **Shop QR Standee** in the top navigation.
3. Review your Cyber Café Name, Address, Phone Number, and UPI ID.
4. Click **Print Counter Standee (A4)** to print your physical QR poster.
5. Place this printed standee on your cyber café desk or counter.
6. When customers scan it with their phone camera or Google Lens, the Customer Print App will open immediately!

---

## 💳 Payment Gateway & Cash Workflow

### 1. Online UPI Payment Flow
- CyberPrint generates an official NPCI UPI QR code (`upi://pay?pa=...&pn=...&am=...`).
- When opened on mobile, customer can tap **Open Google Pay / PhonePe App** to pay with 1 click.
- For local testing or development, the UI includes a **Simulate Successful UPI Payment** sandbox trigger that verifies payment and immediately dispatches the print job.

### 2. Counter Cash Payment Flow
1. Customer uploads document and selects **Pay by Cash at Counter (नकद भुगतान)**.
2. The order is created with status **CASH PENDING** (`#CP-XXXXXX`).
3. Customer walks to the counter and informs the operator.
4. The Operator Dashboard flashes a badge: **Cash Pending**.
5. Operator clicks **Confirm Cash**:
   - Enters cash tendered by customer.
   - System calculates change to return.
   - Operator can snap a webcam photo of the cash/bill receipt (optional).
   - Operator clicks **Confirm Cash & Print**.
6. **Only at this moment** is the order marked `PAID` and sent to the printer!

---

## 🖨️ Windows Printer Management & Slicing

### Connecting a Printer
1. Connect your printer via USB or Wi-Fi to your cyber café laptop.
2. Make sure it appears in Windows `Settings > Printers & scanners`.
3. Open the CyberPrint Admin Dashboard -> **Printers**.
4. Click **Set Default** on your preferred printer.
5. Click **Test Print** to verify paper feed and toner.

### Automatic Page Slicing Engine
If a customer has a 20-page document and selects:
- Pages: `3-7`
- Copies: `2`

The internal engine (`server/src/services/pdfAnalyzer.ts`):
1. Reads original PDF.
2. Slices **only pages 3, 4, 5, 6, 7** into a clean new document.
3. Transmits the 5-page document with 2 copies to the Windows spooler.
4. The physical printer prints 10 sheets total, not the whole 20 pages!

---

## 🔒 File Retention & Security Policies

Customer files are private and must not remain on the cyber café laptop permanently:
- Every uploaded document receives a randomized UUID filename.
- Configurable **Retention Period** in Admin -> Pricing Settings (e.g., 24 Hours, 48 Hours, 7 Days, or Immediate Delete).
- A background cron worker automatically sweeps expired files every 30 minutes.

---

## 🧪 Automated Verification Test Suite

To run the complete automated test suite verifying strict page parsing, dynamic pricing, PDF page slicing, business rule payment blocking, and duplicate idempotency:
```bash
cd server
npm test
```

All 6 core tests run with 100% pass verification.

---

## 🌐 Production Deployment (Cloud / VPS)

If hosting the Web Server on a Cloud VPS (e.g. AWS, DigitalOcean, Hostinger):
1. Deploy `server/` and `client/` to your cloud VPS.
2. Set up SSL / HTTPS with a domain (e.g. `https://print.mycybercafe.com`).
3. On your physical Cyber Café laptop, clone the `print-agent/` directory:
   ```bash
   cd print-agent
   npm install
   ```
4. Create a `.env` file in `print-agent/`:
   ```env
   SERVER_URL=https://print.mycybercafe.com
   AGENT_KEY=agent_secret_key_8492019384729102
   ```
5. Run `start-agent.bat` or run `install-autostart.bat` so it launches on Windows boot.
6. The remote print agent will securely poll and stream print jobs from your cloud server and print on your physical shop printer!

---

## 🛠️ Troubleshooting

| Issue | Cause | Solution |
|---|---|---|
| Customer phone cannot open URL on Wi-Fi | Windows Firewall blocking Port 5000 | In PowerShell (Admin): `New-NetFirewallRule -DisplayName "CyberPrint" -Direction Inbound -LocalPort 5000 -Protocol TCP -Action Allow` |
| Printer shows "Offline" | USB cable loose or Windows printer paused | Check printer power, verify in Windows Settings -> Printers, and click "Refresh Printers" in Admin. |
| Cash order not printing | Cash not confirmed yet | The operator must click "Confirm Cash" in the Dashboard. The system will never print unverified cash orders. |
| Customer enters invalid page range (e.g. 1-15 on 8-page doc) | Invalid range | The UI and API automatically block this and display: `Page 15 exceeds total document pages (8)`. |
