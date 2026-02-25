import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class WebSerialService {
  private port: SerialPort | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private readLoop = false;

  private connectedSubject = new BehaviorSubject<boolean>(false);
  private dataSubject = new Subject<Uint8Array>();
  private errorSubject = new Subject<Error>();

  connected$ = this.connectedSubject.asObservable();
  data$ = this.dataSubject.asObservable();
  error$ = this.errorSubject.asObservable();

  get isSupported(): boolean {
    return 'serial' in navigator;
  }

  get isConnected(): boolean {
    return this.connectedSubject.value;
  }

  async requestPort(filters?: SerialPortFilter[]): Promise<SerialPort | null> {
    if (!this.isSupported) return null;
    try {
      this.port = await navigator.serial.requestPort({ filters });
      return this.port;
    } catch (err) {
      // User cancelled the picker or no ports available
      return null;
    }
  }

  async connect(options: SerialOptions = { baudRate: 115200 }): Promise<boolean> {
    if (!this.port) return false;
    try {
      await this.port.open(options);
      this.connectedSubject.next(true);
      this.startReading();
      return true;
    } catch (err) {
      this.errorSubject.next(err as Error);
      return false;
    }
  }

  async disconnect(): Promise<void> {
    this.readLoop = false;
    try {
      if (this.reader) {
        await this.reader.cancel();
        this.reader.releaseLock();
        this.reader = null;
      }
      if (this.writer) {
        this.writer.releaseLock();
        this.writer = null;
      }
      if (this.port) {
        await this.port.close();
      }
    } catch (err) {
      console.warn('[WebSerial] Disconnect error:', err);
    }
    this.connectedSubject.next(false);
  }

  async write(data: Uint8Array | string): Promise<void> {
    if (!this.port?.writable) return;
    if (!this.writer) {
      this.writer = this.port.writable.getWriter();
    }
    const encoded = typeof data === 'string'
      ? new TextEncoder().encode(data)
      : data;
    await this.writer.write(encoded);
  }

  async getPorts(): Promise<SerialPort[]> {
    if (!this.isSupported) return [];
    return navigator.serial.getPorts();
  }

  private async startReading(): Promise<void> {
    if (!this.port?.readable) return;
    this.readLoop = true;

    while (this.readLoop && this.port.readable) {
      try {
        this.reader = this.port.readable.getReader();
        while (this.readLoop) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value) {
            this.dataSubject.next(value);
          }
        }
      } catch (err) {
        if (this.readLoop) {
          this.errorSubject.next(err as Error);
        }
      } finally {
        if (this.reader) {
          this.reader.releaseLock();
          this.reader = null;
        }
      }
    }
  }
}
