import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { WebSerialService } from './web-serial.service';

export type FlashBoardType = 'esp32' | 'arduino' | 'microbit';

export interface FlashProgress {
  stage: 'connecting' | 'erasing' | 'writing' | 'verifying' | 'done' | 'error';
  progress: number; // 0-100
  message: string;
}

export interface FlashOptions {
  boardType: FlashBoardType;
  boardName: string;
  binaryUrl: string;
  chip?: string;       // esp32, esp32s3, etc.
  baudRate?: number;
  flashMode?: string;
  flashFreq?: string;
  flashAddress?: number; // flash start address, defaults to 0x0
}

@Injectable({ providedIn: 'root' })
export class WebFlasherService {
  private webSerial = inject(WebSerialService);

  private progressSubject = new Subject<FlashProgress>();
  private flashingSubject = new BehaviorSubject<boolean>(false);
  private abortController: AbortController | null = null;

  progress$ = this.progressSubject.asObservable();
  flashing$ = this.flashingSubject.asObservable();

  get isFlashing(): boolean { return this.flashingSubject.value; }

  /**
   * Flash firmware to a connected device.
   * For ESP32: uses esptool-js via Web Serial API
   * For Arduino: downloads binary for manual flash
   * For micro:bit: downloads .hex file
   */
  async flash(options: FlashOptions): Promise<boolean> {
    if (this.isFlashing) {
      console.warn('[WebFlasher] Flash already in progress');
      return false;
    }

    this.flashingSubject.next(true);
    this.abortController = new AbortController();

    try {
      switch (options.boardType) {
        case 'esp32':
          return await this.flashEsp32(options);
        case 'arduino':
          return await this.downloadFirmware(options, 'hex');
        case 'microbit':
          return await this.downloadFirmware(options, 'hex');
        default:
          return await this.downloadFirmware(options, 'bin');
      }
    } catch (error) {
      this.progressSubject.next({
        stage: 'error',
        progress: 0,
        message: error instanceof Error ? error.message : 'Flash failed'
      });
      return false;
    } finally {
      this.flashingSubject.next(false);
      this.abortController = null;
    }
  }

  /**
   * Cancel an ongoing flash operation.
   */
  cancel(): void {
    if (this.abortController) {
      this.abortController.abort();
    }
  }

  /**
   * ESP32 flashing via esptool-js and Web Serial API.
   */
  private async flashEsp32(options: FlashOptions): Promise<boolean> {
    if (!this.webSerial.isSupported) {
      throw new Error('Web Serial API is not supported in this browser. Use Chrome or Edge.');
    }

    this.emitProgress('connecting', 0, 'Requesting serial port...');

    // Request a port from user (requires user gesture)
    const port = await this.webSerial.requestPort();
    if (!port) {
      throw new Error('No serial port selected');
    }

    this.emitProgress('connecting', 10, 'Downloading firmware...');

    // Download the compiled binary from the server
    const firmwareData = await this.fetchFirmware(options.binaryUrl);

    this.emitProgress('connecting', 20, 'Loading esptool...');

    // Dynamically import esptool-js
    let ESPLoader: any;
    let Transport: any;
    try {
      const esptoolModule = await import('esptool-js');
      ESPLoader = esptoolModule.ESPLoader;
      Transport = esptoolModule.Transport;
    } catch (importErr) {
      console.warn('[WebFlasher] Failed to import esptool-js:', importErr);
      // Fall back to download mode
      return this.downloadFirmware(options, 'bin');
    }

    this.emitProgress('connecting', 25, 'Connecting to device...');

    let transport: any = null;

    try {
      transport = new Transport(port);

      const loaderTerminal = {
        clean: () => {},
        writeLine: (data: string) => { console.log('[esptool]', data); },
        write: (data: string) => { console.log('[esptool]', data); }
      };

      const esploader = new ESPLoader({
        transport,
        baudrate: options.baudRate || 460800,
        romBaudrate: 115200,
        terminal: loaderTerminal,
      });

      this.emitProgress('connecting', 30, 'Detecting chip...');

      // Connect and detect the chip
      const chip = await esploader.main();

      this.emitProgress('erasing', 40, `Found ${chip}, preparing flash...`);

      // Convert the firmware ArrayBuffer to a binary string for esptool-js
      const firmwareUint8 = new Uint8Array(firmwareData);
      const binaryString = esploader.ui8ToBstr(firmwareUint8);

      const flashAddress = options.flashAddress ?? 0x0;

      // Configure flash options
      const flashOpts = {
        fileArray: [{
          data: binaryString,
          address: flashAddress,
        }],
        flashSize: 'keep',
        flashMode: options.flashMode || 'dio',
        flashFreq: options.flashFreq || '80m',
        eraseAll: false,
        compress: true,
        reportProgress: (fileIndex: number, written: number, total: number) => {
          const pct = Math.round((written / total) * 100);
          const overallProgress = 40 + Math.round((written / total) * 55);
          this.emitProgress('writing', overallProgress, `Writing firmware: ${pct}%`);
        },
      };

      await esploader.writeFlash(flashOpts);

      this.emitProgress('done', 100, 'Flash complete! Resetting device...');

      // Reset the device after flashing
      await esploader.after('hard_reset');
      await transport.disconnect();

      return true;
    } catch (flashErr) {
      // Clean up transport on error
      if (transport) {
        try { await transport.disconnect(); } catch (_) { /* ignore */ }
      }
      console.error('[WebFlasher] esptool-js flash failed:', flashErr);
      throw new Error(
        'Flash failed: ' + (flashErr instanceof Error ? flashErr.message : String(flashErr))
      );
    }
  }

  /**
   * Fallback: download firmware file for manual flashing by the user.
   * The browser will prompt a file download dialog.
   */
  private async downloadFirmware(options: FlashOptions, extension: string): Promise<boolean> {
    this.emitProgress('writing', 30, 'Downloading firmware file...');

    const firmwareData = await this.fetchFirmware(options.binaryUrl);
    const blob = new Blob([firmwareData], { type: 'application/octet-stream' });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;

    // Sanitize board name for filename
    const safeBoardName = options.boardName.replace(/[^a-zA-Z0-9_-]/g, '_');
    anchor.download = `firmware-${safeBoardName}.${extension}`;

    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);

    let instructionMsg = `Firmware downloaded as firmware-${safeBoardName}.${extension}. `;
    if (options.boardType === 'microbit') {
      instructionMsg += 'Drag the file to the MICROBIT drive to flash.';
    } else if (options.boardType === 'arduino') {
      instructionMsg += 'Use Arduino IDE to upload the firmware.';
    }

    this.emitProgress('done', 100, instructionMsg);
    return true;
  }

  /**
   * Download firmware binary from a URL.
   */
  private async fetchFirmware(url: string): Promise<ArrayBuffer> {
    const response = await fetch(url, {
      signal: this.abortController?.signal,
    });
    if (!response.ok) {
      throw new Error(`Failed to download firmware: HTTP ${response.status}`);
    }
    return response.arrayBuffer();
  }

  /**
   * Emit a progress update.
   */
  private emitProgress(stage: FlashProgress['stage'], progress: number, message: string): void {
    this.progressSubject.next({ stage, progress, message });
  }

  /**
   * Detect board type from a board name string.
   */
  static detectBoardType(boardName: string): FlashBoardType {
    const name = boardName.toLowerCase();
    if (name.includes('esp32') || name.includes('esp8266') || name.includes('esp')) {
      return 'esp32';
    }
    if (name.includes('microbit') || name.includes('micro:bit')) {
      return 'microbit';
    }
    return 'arduino';
  }

  /**
   * Check if Web Serial-based flashing is available (ESP32 only).
   */
  get isWebSerialFlashSupported(): boolean {
    return this.webSerial.isSupported;
  }
}
