# Printora — Client Delivery & Shop Setup Guide

Use this 10-minute checklist whenever you sell and install **Printora** for a new Cyber Café, Xerox Shop, or College Print Center.

---

## Step 1: Prerequisites on Client's Windows Laptop (5 Mins)
1. **Install Node.js (v20 or v22 LTS):** https://nodejs.org/
2. **Install SumatraPDF (Silent Hardware Printing Engine):**
   Open PowerShell and run:
   ```powershell
   winget install SumatraPDF.SumatraPDF -e
   ```
3. **Connect Client's Physical Printer (HP / Canon / Epson / Brother):**
   - Connect via USB or Wi-Fi and verify a Windows Test Page prints cleanly.

---

## Step 2: Copy Printora & Create Fresh Client Config (3 Mins)
1. Copy the `Printora` folder (or clone `https://github.com/GulameWarish/Printora.git`) into `C:\Printora`.
2. Install dependencies (if not copied):
   ```powershell
   cd C:\Printora\server && npm install
   cd C:\Printora\client && npm install && npm run build
   cd C:\Printora\print-agent && npm install
   ```
3. **Delete old database** (`C:\Printora\server\data\cyberprint.db*`) so the client gets a clean database.
4. Create `C:\Printora\server\.env` with the client's own credentials:
   ```env
   ADMIN_USERNAME=client_username
   ADMIN_PASSWORD=ClientStrongPassword@123
   JWT_SECRET=random_secret_string_for_this_client
   PORT=5000
   # Optional: Add client's Neon PostgreSQL URL if using cloud DB
   # DATABASE_URL=postgresql://...
   ```
5. Allow Port `5000` in Windows Firewall (Run PowerShell as Administrator):
   ```powershell
   netsh advfirewall firewall add rule name="Printora Server 5000" dir=in action=allow protocol=TCP localport=5000 profile=any
   ```

---

## Step 3: Configure Shop Details & Printer (2 Mins)
1. Double-click `C:\Printora\scripts\start-all.bat`.
2. Login at `http://localhost:5000/#/admin`.
3. **Shop QR Standee tab:**
   - Enter Client's **Shop Name, Address, Phone**, and **Client's UPI ID** (e.g. `client@ybl`).
   - Click **Update Standee Text** and print the A4 QR Poster to laminate for their counter!
4. **Printers tab:**
   - Click **Refresh Printers** -> Click **Set Default** on their physical printer -> Click **Test Print**.
5. **Pricing tab:**
   - Set their B&W, Color, and Duplex rates.

---

## Step 4: One-Click Desktop & Auto-Start Setup
1. Right-click `C:\Printora\scripts\start-all.bat` -> **Send to -> Desktop (create shortcut)** -> Rename to **"Start Printora"**.
2. Press `Win + R` -> type `shell:startup` -> paste a copy of that shortcut so Printora starts automatically whenever the laptop turns on.

---

## Optional: 4G/5G Remote Access (Without Same Wi-Fi)
If the client wants customers to upload & pay from home/college on 4G/5G:
1. Run `C:\Printora\scripts\start-public-tunnel.bat`.
2. Copy the `https://....trycloudflare.com` URL and paste it in **Admin -> Shop QR Standee -> Mobile QR Base URL** (or set it as `VITE_API_URL` on Cloudflare Pages).
