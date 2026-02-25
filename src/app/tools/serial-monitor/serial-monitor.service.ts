import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject, Subscription } from 'rxjs';
import { Buffer } from 'buffer';
import { ProjectService } from '../../services/project.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ConfigService } from '../../services/config.service';
import { WebSerialService } from '../../services/web-serial.service';
import { SerialService } from '../../services/serial.service';

// Declare Electron API global interface
declare global {
  interface Window {
    electronAPI: {
      SerialPort: {
        list: () => Promise<any[]>;
        create: (options: any) => any;
      }
    }
  }
}

@Injectable({
  providedIn: 'root'
})
export class SerialMonitorService {
  // Maximum data items; old entries are trimmed to save memory
  private static readonly MAX_DATA_SIZE = 100000;
  // Retained count after trimming (batch trim to avoid frequent operations)
  private static readonly TRIM_TARGET_SIZE = 90000;

  viewMode = {
    showHex: false,
    showCtrlChar: false,
    autoWrap: true,
    autoScroll: true,
    showTimestamp: true,
  }

  inputMode = {
    hexMode: false,
    sendByEnter: false,
    endR: true,
    endN: true,
  }

  dataList: dataItem[] = [];

  dataUpdated = new Subject<void | dataItem>();

  // Serial port properties
  private serialPort: any = null;
  private lastDataTime = 0;
  private firstDataTime = 0;
  private isConnected = false;

  // Throttle control for UI updates: max ~20/s under high-frequency data
  private static readonly UPDATE_THROTTLE_MS = 50;
  private updateThrottleTimer: any = null;

  // Buffer chunk accumulation: avoid high-frequency Buffer.concat
  private pendingChunks: Buffer[] = [];
  private pendingItem: dataItem | null = null;

  // Status observables
  connectionStatus = new BehaviorSubject<boolean>(false);
  availablePorts = new BehaviorSubject<any[]>([]);

  sendHistoryList = [];

  quickSendList: QuickSendItem[] = []

  // Web Serial subscription for data stream
  private webSerialDataSub: Subscription | null = null;
  private webSerialErrorSub: Subscription | null = null;

  // Always in web mode for the SaaS platform
  private get isWebMode(): boolean {
    return true;
  }

  constructor(
    private projectService: ProjectService,
    private message: NzMessageService,
    private configService: ConfigService,
    private webSerialService: WebSerialService,
    private serialService: SerialService
  ) {
    this.loadQuickSendList();
  }

  /**
   * Get available serial ports
   */
  async getPortsList(): Promise<any[]> {
    if (this.isWebMode) {
      // In web mode, paired ports are fetched from Web Serial API
      return this.serialService.getPairedPorts();
    }

    if (!window.electronAPI?.SerialPort) {
      console.warn('SerialPort not available');
      return [];
    }
    try {
      const ports = await window.electronAPI.SerialPort.list();
      this.availablePorts.next(ports);
      return ports;
    } catch (error) {
      console.error('Failed to get serial port list:', error);
      return [];
    }
  }

  /**
   * Connect to a serial port
   * @param options Serial config options {path, baudRate, ...}
   */
  async connect(options: any): Promise<boolean> {
    if (this.isConnected) {
      await this.disconnect();
    }

    if (this.isWebMode) {
      return this.connectWebSerial(options);
    }

    return this.connectElectron(options);
  }

  /**
   * Connect using Web Serial API
   */
  private async connectWebSerial(options: any): Promise<boolean> {
    try {
      // Get the port object from the SerialService (selected by user gesture)
      const selectedPort = this.serialService.getSelectedWebSerialPort();
      if (!selectedPort) {
        this.message.warning('Please select a serial port first');
        return false;
      }

      // Set the port on WebSerialService by requesting or reusing it
      // The port was already selected via requestPort() in the component
      (this.webSerialService as any).port = selectedPort;

      const serialOptions: SerialOptions = {
        baudRate: options.baudRate || 9600,
        dataBits: options.dataBits || 8,
        stopBits: options.stopBits || 1,
        parity: options.parity || 'none',
        flowControl: options.flowControl || 'none',
      };

      const success = await this.webSerialService.connect(serialOptions);
      if (!success) {
        this.message.error('Failed to open serial port');
        return false;
      }

      this.isConnected = true;
      this.connectionStatus.next(true);

      // Subscribe to incoming data
      this.webSerialDataSub = this.webSerialService.data$.subscribe((data: Uint8Array) => {
        this.processReceivedData(Buffer.from(data));
      });

      // Subscribe to errors
      this.webSerialErrorSub = this.webSerialService.error$.subscribe((err: Error) => {
        console.error('Web Serial error:', err);
        this.message.error(`Serial error: ${err.message}`);
      });

      // Log connection info
      this.dataList.push({
        time: new Date().toLocaleTimeString(),
        data: Buffer.from(`[Connected: ${options.path || 'Web Serial'} ${options.baudRate} baud ${options.dataBits} data bits ${options.stopBits} stop bits ${options.parity} parity ${options.flowControl} flow control]`),
        dir: 'SYS',
        isError: false
      });
      this.dataUpdated.next();

      return true;
    } catch (error) {
      console.error('Web Serial connect failed:', error);
      this.message.error(`Connect failed: ${(error as Error).message || error}`);
      this.isConnected = false;
      this.connectionStatus.next(false);
      return false;
    }
  }

  /**
   * Connect using Electron SerialPort
   */
  private async connectElectron(options: any): Promise<boolean> {
    try {
      const serialOptions = {
        path: options.path,
        baudRate: options.baudRate || 9600,
        dataBits: options.dataBits || 8,
        stopBits: options.stopBits || 1,
        parity: options.parity || 'none',
        flowControl: options.flowControl || 'none',
        autoOpen: false
      };

      if (!window.electronAPI?.SerialPort) {
        this.message.warning('Serial port functionality is not available');
        return false;
      }
      this.serialPort = window.electronAPI.SerialPort.create(serialOptions);

      return new Promise((resolve, reject) => {
        this.serialPort.on('open', () => {
          this.isConnected = true;
          this.connectionStatus.next(true);
          this.setupDataListeners();

          this.dataList.push({
            time: new Date().toLocaleTimeString(),
            data: Buffer.from(`[Connected: ${options.path} ${options.baudRate} baud ${options.dataBits} data bits ${options.stopBits} stop bits ${options.parity} parity ${options.flowControl} flow control]`),
            dir: 'SYS',
            isError: false
          });
          this.dataUpdated.next();

          resolve(true);
        });

        this.serialPort.on('error', (err: any) => {
          console.error('Serial port error:', err);
          this.message.error(`Serial error: ${err.message || err}`);
          this.isConnected = false;
          this.connectionStatus.next(false);
          reject(err);
        });

        this.serialPort.open((err: any) => {
          if (err) {
            console.error('Failed to open serial port:', err);
            this.message.error(`Failed to open port: ${err.message || err}`);
            this.isConnected = false;
            this.connectionStatus.next(false);
            reject(err);
          }
        });
      });
    } catch (error) {
      console.error('Serial connect failed:', error);
      this.message.error(`Connect failed: ${(error as Error).message || error}`);
      this.isConnected = false;
      this.connectionStatus.next(false);
      return false;
    }
  }

  /**
   * Set up Electron serial data listeners
   */
  private setupDataListeners() {
    if (!this.serialPort) return;

    this.serialPort.on('data', (data) => {
      this.processReceivedData(data);
    });

    this.serialPort.on('close', () => {
      this.isConnected = false;
      this.connectionStatus.next(false);
    });
  }

  /**
   * Process received data.
   * Groups data into records based on time intervals:
   * 1. New record if >1s since last data
   * 2. New record if >10s since first data in current record
   * 3. Otherwise appends to current record
   */
  private processReceivedData(data) {
    const currentTime = Date.now();
    const timeString = new Date().toLocaleTimeString();

    if (this.dataList.length === 0 ||
      currentTime - this.lastDataTime > 1000 ||
      currentTime - this.firstDataTime > 10000 ||
      this.dataList[this.dataList.length - 1].dir !== 'RX') {
      // Flush pending chunks from previous record
      this.flushPendingChunks();
      // Create new data item
      let item: dataItem = {
        time: timeString,
        data: data,
        dir: 'RX',
        isError: false
      }
      this.dataList.push(item);
      this.pendingItem = item;
      this.pendingChunks = [data];
      this.firstDataTime = currentTime;
    } else {
      // Append chunk (O(1) push, defer concat)
      this.pendingChunks.push(data);
    }

    this.lastDataTime = currentTime;
    this.trimDataListIfNeeded();
    this.scheduleUpdate();
  }

  /**
   * Leading + trailing edge throttle for UI notifications:
   * - First data arrives: immediate notification (leading edge)
   * - Subsequent data within throttle window: suppressed
   * - Window ends: final notification (trailing edge)
   */
  private scheduleUpdate() {
    if (this.updateThrottleTimer === null) {
      this.flushPendingChunks();
      this.dataUpdated.next();
      this.updateThrottleTimer = setTimeout(() => {
        this.updateThrottleTimer = null;
        this.flushPendingChunks();
        this.dataUpdated.next();
      }, SerialMonitorService.UPDATE_THROTTLE_MS);
    }
  }

  /**
   * Merge accumulated data chunks into the current record (lazy merge).
   * Under high-frequency data, each append is O(1) push;
   * Buffer.concat only runs before UI notification or new record creation.
   */
  private flushPendingChunks() {
    if (!this.pendingItem || this.pendingChunks.length === 0) return;
    if (this.pendingChunks.length > 1) {
      const combined = Buffer.concat(this.pendingChunks);
      this.pendingItem.data = combined;
      this.pendingChunks = [combined];
    }
    if (!this.pendingItem.isError && Buffer.isBuffer(this.pendingItem.data)) {
      this.pendingItem.isError = this.pendingItem.data.includes('error:');
    }
  }

  /**
   * Trim data list when exceeding maximum size
   */
  private trimDataListIfNeeded() {
    if (this.dataList.length > SerialMonitorService.MAX_DATA_SIZE) {
      const removeCount = this.dataList.length - SerialMonitorService.TRIM_TARGET_SIZE;
      this.dataList = this.dataList.slice(removeCount);
    }
  }

  /**
   * Send data to serial port
   */
  sendData(data: string, mode = 'text', IgnoreEnd = false): Promise<boolean> {
    if (!this.isConnected) {
      this.message.warning('Serial port not connected');
      return Promise.resolve(false);
    }

    let bufferToSend;
    if (typeof data === 'string') {
      if (this.inputMode.hexMode || mode === 'hex') {
        const hexString = data.replace(/[^0-9A-Fa-f]/g, '');
        const paddedHex = hexString.length % 2 ? '0' + hexString : hexString;
        bufferToSend = Buffer.from(paddedHex, 'hex');
      } else {
        let textToSend = data;
        if (!IgnoreEnd) {
          if (this.inputMode.endR) {
            textToSend += '\r';
          }
          if (this.inputMode.endN) {
            textToSend += '\n';
          }
        }
        bufferToSend = Buffer.from(textToSend);
      }
    } else {
      bufferToSend = data;
    }

    // Web mode: use WebSerialService.write()
    if (this.isWebMode) {
      return this.webSerialService.write(new Uint8Array(bufferToSend)).then(() => {
        this.dataList.push({
          time: new Date().toLocaleTimeString(),
          data: bufferToSend,
          dir: 'TX',
          isError: false
        });
        this.dataUpdated.next();
        return true;
      }).catch((err) => {
        console.error('Failed to send data:', err);
        return false;
      });
    }

    // Electron mode
    if (!this.serialPort) {
      this.message.warning('Serial port not connected');
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      this.serialPort.write(bufferToSend, (err: any) => {
        if (err) {
          console.error('Failed to send data:', err);
          resolve(false);
        } else {
          this.dataList.push({
            time: new Date().toLocaleTimeString(),
            data: bufferToSend,
            dir: 'TX',
            isError: false
          });
          this.dataUpdated.next();
          resolve(true);
        }
      });
    });
  }

  /**
   * Disconnect from serial port
   */
  async disconnect(): Promise<boolean> {
    // Flush remaining pending data chunks
    this.flushPendingChunks();
    this.pendingItem = null;
    this.pendingChunks = [];

    // Clean up Web Serial subscriptions
    if (this.webSerialDataSub) {
      this.webSerialDataSub.unsubscribe();
      this.webSerialDataSub = null;
    }
    if (this.webSerialErrorSub) {
      this.webSerialErrorSub.unsubscribe();
      this.webSerialErrorSub = null;
    }

    if (!this.isConnected) {
      return true;
    }

    // Web mode: disconnect via WebSerialService
    if (this.isWebMode) {
      try {
        await this.webSerialService.disconnect();
        this.isConnected = false;
        this.connectionStatus.next(false);
        return true;
      } catch (err) {
        console.error('Web Serial disconnect error:', err);
        this.isConnected = false;
        this.connectionStatus.next(false);
        return false;
      }
    }

    // Electron mode
    if (!this.serialPort) {
      return true;
    }

    return new Promise((resolve) => {
      this.serialPort.close((err: any) => {
        if (err) {
          console.error('Failed to close serial port:', err);
          this.message.error(`Failed to close port: ${err.message || err}`);
          resolve(false);
        } else {
          this.isConnected = false;
          this.connectionStatus.next(false);
          this.serialPort = null;
          resolve(true);
        }
      });
    });
  }

  /**
   * Clear data list
   */
  clearData() {
    this.dataList = [];
    this.pendingItem = null;
    this.pendingChunks = [];
  }

  /**
   * Check if port is connected
   */
  isPortConnected(): boolean {
    return this.isConnected;
  }


  async exportData() {
    if (this.dataList.length === 0) {
      console.warn('No data to export');
      return;
    }

    this.exportDataWeb();
  }

  /**
   * Export data in web mode using Blob download
   */
  private exportDataWeb() {
    const fileContent = this.buildExportContent();
    const blob = new Blob([fileContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'log_' + new Date().toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).replace(/[/,:]/g, '_').replace(/\s/g, '_') + '.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.message.success('Data exported');
  }

  /**
   * Build export content string from data list
   */
  private buildExportContent(): string {
    let fileContent = '';

    for (const item of this.dataList) {
      if (this.viewMode.showTimestamp) {
        fileContent += `[${item.time}] `;
        fileContent += item.dir;
      }

      let dataContent = '';
      if (this.viewMode.showHex) {
        if (Buffer.isBuffer(item.data)) {
          dataContent = Array.from(item.data)
            .map(byte => byte.toString(16).padStart(2, '0'))
            .join(' ');
        } else {
          dataContent = Buffer.from(String(item.data)).toString('hex');
        }
      } else {
        let textData = '';
        if (Buffer.isBuffer(item.data)) {
          textData = item.data.toString();
        } else {
          textData = String(item.data);
        }

        if (this.viewMode.showCtrlChar) {
          dataContent = textData
            .replace(/\r\n/g, '\\r\\n\n')
            .replace(/\n/g, '\\n\n')
            .replace(/\r/g, '\\r\n')
            .replace(/\t/g, '\\t')
            .replace(/\f/g, '\\f')
            .replace(/\v/g, '\\v')
            .replace(/\0/g, '\\0');
        } else {
          dataContent = textData;
        }
      }

      fileContent += dataContent;

      if (this.viewMode.autoWrap || fileContent.endsWith('\n')) {
        // Already has newline
      } else {
        fileContent += '\n';
      }
    }

    return fileContent;
  }

  /**
   * Send control signal (DTR/RTS) to serial port
   * @param signalType Signal type: 'DTR' or 'RTS'
   * @param state Signal state: true to set, false to clear, undefined to toggle
   * @returns Whether the operation succeeded
   */
  sendSignal(signalType: 'DTR' | 'RTS', state?: boolean): Promise<boolean> {
    if (!this.isConnected) {
      this.message.warning('Serial port not connected');
      return Promise.resolve(false);
    }

    // Web Serial API does not support DTR/RTS signals directly
    if (this.isWebMode) {
      this.dataList.push({
        time: new Date().toLocaleTimeString(),
        data: Buffer.from(`[${signalType} signal not supported in web mode]`),
        dir: 'SYS',
        isError: false
      });
      this.dataUpdated.next();
      return Promise.resolve(false);
    }

    if (!this.serialPort) {
      this.message.warning('Serial port not connected');
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      try {
        const methodName = signalType.toLowerCase();
        if (state === undefined && typeof this.serialPort[methodName + 'Bool'] === 'function') {
          state = !this.serialPort[methodName + 'Bool']();
        }

        this.serialPort.set({ [methodName]: state }, (err: any) => {
          if (err) {
            console.error(`Failed to set ${signalType} signal:`, err);
            this.message.error(`Failed to set ${signalType} signal`);
            resolve(false);
          } else {
            this.dataList.push({
              time: new Date().toLocaleTimeString(),
              data: Buffer.from(`[Set ${signalType} signal: ${state ? 'ON' : 'OFF'}]`),
              dir: 'SYS',
              isError: false
            });
            this.dataUpdated.next();
            resolve(true);
          }
        });
      } catch (error) {
        console.error('Error sending signal:', error);
        this.message.error('Failed to send signal');
        resolve(false);
      }
    });
  }

  saveQuickSendList() {
    this.configService.data.quickSendList = this.quickSendList;
    this.configService.save();
  }

  loadQuickSendList() {
    if (this.configService.data?.quickSendList) {
      try {
        this.quickSendList = this.configService.data.quickSendList;
      } catch (e) {
        console.error('Failed to parse quick send list:', e);
      }
    } else {
      this.quickSendList = [
        { name: 'DTR', type: 'signal', data: 'DTR' },
        { name: 'RTS', type: 'signal', data: 'RTS' },
        { name: 'Send Text', type: 'text', data: 'This is aily blockly' },
        { name: 'Send Hex', type: 'hex', data: 'FF FF A1 A2 A3 A4 A5' }
      ];
    }
  }
}

export interface dataItem {
  time: string,
  data: any,
  dir: 'TX' | 'RX' | 'SYS',
  isError?: boolean,
  searchHighlight?: boolean,
  showHex?: boolean,
  highlight?: boolean,
}

export interface QuickSendItem {
  "name": string,
  "type": "signal" | "text" | "hex",
  "data": string
}
