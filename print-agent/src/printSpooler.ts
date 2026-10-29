import { exec } from 'child_process';
import util from 'util';
import fs from 'fs';
import path from 'path';

const execPromise = util.promisify(exec);

export interface SpoolOptions {
  filePath: string;
  printerName: string;
  copies: number;
  colorMode: 'BW' | 'COLOR';
  sideMode: 'SINGLE' | 'DOUBLE';
  paperSize: string;
}

export interface SpoolResult {
  success: boolean;
  message: string;
  printerUsed: string;
  spooledPages: number;
}

/**
 * Sends a prepared PDF document to the target Windows printer.
 */
export async function spoolToWindowsPrinter(options: SpoolOptions): Promise<SpoolResult> {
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
  } catch (err: any) {
    console.error(`[Spooler Error] Failed printing to "${printerName}":`, err.message);
    throw new Error(`Windows printer error (${printerName}): ${err.message}`);
  }
}
