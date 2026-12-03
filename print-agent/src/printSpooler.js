import { exec } from 'child_process';
import util from 'util';
import fs from 'fs';
import path from 'path';
const execPromise = util.promisify(exec);
/**
 * Sends a prepared PDF document to the target Windows printer.
 */
export async function spoolToWindowsPrinter(options) {
    const { filePath, printerName, copies = 1 } = options;
    if (!fs.existsSync(filePath)) {
        throw new Error(`File to print does not exist on disk: ${filePath}`);
    }
    const normalizedPath = path.resolve(filePath).replace(/\\/g, '\\\\');
    console.log(`[Spooler] Spooling ${copies} cop(ies) to printer "${printerName}" for file: ${path.basename(filePath)}`);
    // Create local spool archive directory for cyber café tracking & verification
    const agentSpoolDir = path.resolve(process.cwd(), 'agent_spool');
    if (!fs.existsSync(agentSpoolDir)) {
        fs.mkdirSync(agentSpoolDir, { recursive: true });
    }
    const spoolRecordName = `spooled_${Date.now()}_${path.basename(filePath)}`;
    const spoolRecordPath = path.join(agentSpoolDir, spoolRecordName);
    fs.copyFileSync(filePath, spoolRecordPath);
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
    // Native Windows Physical Print via SumatraPDF (or PowerShell fallback):
    try {
        const sumatraCandidates = [
            path.resolve(process.cwd(), 'SumatraPDF.exe'),
            'C:\\Program Files\\SumatraPDF\\SumatraPDF.exe',
            path.join(process.env.LOCALAPPDATA || '', 'SumatraPDF', 'SumatraPDF.exe'),
        ];
        const sumatraPath = sumatraCandidates.find((p) => p && fs.existsSync(p));
        const colorFlag = options.colorMode === 'COLOR' ? 'color' : 'monochrome';
        const sideFlag = options.sideMode === 'DOUBLE' ? 'duplex' : 'simplex';

        if (sumatraPath) {
            console.log(`[Spooler] Using headless SumatraPDF (${copies} copy/copies, ${colorFlag}, ${sideFlag}) -> "${printerName}"...`);
            await execPromise(
                `"${sumatraPath}" -print-to "${printerName}" -print-settings "${copies}x,${colorFlag},${sideFlag}" -silent "${filePath}"`
            );
        } else {
            for (let c = 1; c <= copies; c++) {
                console.log(`[Spooler] Sending copy ${c}/${copies} to "${printerName}"...`);
                const psCommand = `
          $proc = Start-Process -FilePath "${normalizedPath}" -Verb PrintTo -ArgumentList '"${printerName}"' -PassThru
          if ($proc) {
            Start-Sleep -Seconds 8
            if (-not $proc.HasExited) {
              try { $proc.CloseMainWindow() } catch {}
              Start-Sleep -Seconds 2
              if (-not $proc.HasExited) {
                try { $proc.Kill() } catch {}
              }
            }
          }
        `;
                await execPromise(`powershell -NoProfile -Command "${psCommand.replace(/\r?\n/g, ' ')}"`);
            }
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
