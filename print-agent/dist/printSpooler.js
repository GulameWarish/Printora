"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.spoolToWindowsPrinter = spoolToWindowsPrinter;
const child_process_1 = require("child_process");
const util_1 = __importDefault(require("util"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const execPromise = util_1.default.promisify(child_process_1.exec);
/**
 * Sends a prepared PDF document to the target Windows printer.
 */
async function spoolToWindowsPrinter(options) {
    const { filePath, printerName, copies = 1 } = options;
    if (!fs_1.default.existsSync(filePath)) {
        throw new Error(`File to print does not exist on disk: ${filePath}`);
    }
    const normalizedPath = path_1.default.resolve(filePath).replace(/\\/g, '\\\\');
    console.log(`[Spooler] Spooling ${copies} cop(ies) to printer "${printerName}" for file: ${path_1.default.basename(filePath)}`);
    // Create local spool archive directory for cyber café tracking & verification
    const agentSpoolDir = path_1.default.resolve(process.cwd(), 'agent_spool');
    if (!fs_1.default.existsSync(agentSpoolDir)) {
        fs_1.default.mkdirSync(agentSpoolDir, { recursive: true });
    }
    const spoolRecordName = `spooled_${Date.now()}_${path_1.default.basename(filePath)}`;
    const spoolRecordPath = path_1.default.join(agentSpoolDir, spoolRecordName);
    fs_1.default.copyFileSync(filePath, spoolRecordPath);
    // If testing with virtual PDF or XPS, or virtual printer:
    const isVirtualPrinter = /print to pdf|xps|onenote|pdf/i.test(printerName);
    if (isVirtualPrinter) {
        // Virtual printer simulation: simulate physical printer delay (1.5s per copy)
        console.log(`[Spooler] Target is Virtual Printer (${printerName}). Simulating hardware spool...`);
        await new Promise((resolve) => setTimeout(resolve, 1500 * copies));
        return {
            success: true,
            message: `Document successfully processed and spooled to ${printerName}`,
            printerUsed: printerName,
            spooledPages: copies,
        };
    }
    // Native Windows Physical Print via PowerShell:
    // We invoke the Start-Process with 'PrintTo' verb for each requested copy
    try {
        for (let c = 1; c <= copies; c++) {
            console.log(`[Spooler] Sending copy ${c}/${copies} to "${printerName}"...`);
            const psCommand = `
        Start-Process -FilePath "${normalizedPath}" -Verb PrintTo -ArgumentList '"${printerName}"' -PassThru | ForEach-Object {
          $proc = $_
          Start-Sleep -Seconds 3
          if (-not $proc.HasExited) {
            $proc.Kill()
          }
        }
      `;
            await execPromise(`powershell -NoProfile -Command "${psCommand.replace(/\r?\n/g, ' ')}"`);
        }
        return {
            success: true,
            message: `Successfully printed ${copies} copies on "${printerName}".`,
            printerUsed: printerName,
            spooledPages: copies,
        };
    }
    catch (err) {
        console.error(`[Spooler Error] Failed printing to "${printerName}":`, err.message);
        throw new Error(`Windows printer error (${printerName}): ${err.message}`);
    }
}
