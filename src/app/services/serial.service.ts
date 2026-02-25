import { Injectable } from '@angular/core';
import { WebSerialService } from './web-serial.service';

@Injectable({
  providedIn: 'root'
})
export class SerialService {

  // 编译上传时，通过这里获取串口
  currentPort;

  // Holds the currently selected Web Serial port object for connect/disconnect
  private selectedWebSerialPort: SerialPort | null = null;

  constructor(private webSerialService: WebSerialService) { }

  isWebSerialSupported(): boolean {
    return this.webSerialService.isSupported;
  }

  /**
   * Prompt the user to select a serial port via the Web Serial picker.
   * Returns a list with a single PortItem on success, or an empty list
   * if the user cancels or Web Serial is unavailable.
   */
  async getSerialPorts(): Promise<PortItem[]> {
    if (!this.isWebSerialSupported()) {
      console.warn('Web Serial API is not supported in this browser. Use Chrome or Edge.');
      return [];
    }

    try {
      const port = await this.webSerialService.requestPort();
      if (!port) return [];

      this.selectedWebSerialPort = port;
      const info = port.getInfo();
      return [{
        port: port,
        name: info.usbProductId ? `USB Device (${info.usbVendorId}:${info.usbProductId})` : 'Serial Device',
        text: 'Serial Port',
        type: 'serial',
        icon: 'fa-light fa-usb-drive',
      }];
    } catch (error) {
      if ((error as Error).name === 'NotFoundError') {
        return []; // User cancelled the port selection
      }
      throw error;
    }
  }

  /**
   * Returns previously-paired ports without triggering the browser picker.
   */
  async getPairedPorts(): Promise<PortItem[]> {
    if (!this.isWebSerialSupported()) return [];

    try {
      const ports = await this.webSerialService.getPorts();
      return ports.map((port: SerialPort, index: number) => {
        const info = port.getInfo();
        return {
          port: port,
          name: info.usbProductId ? `USB Device (${info.usbVendorId}:${info.usbProductId})` : `Serial Port ${index + 1}`,
          text: `Port ${index + 1}`,
          type: 'serial',
          icon: 'fa-light fa-usb-drive',
        };
      });
    } catch {
      return [];
    }
  }

  /**
   * Returns the underlying WebSerialService for direct data streaming
   * and connect/disconnect operations in web mode.
   */
  getWebSerialService(): WebSerialService {
    return this.webSerialService;
  }

  /**
   * Get the currently selected Web Serial port (from requestPort).
   */
  getSelectedWebSerialPort(): SerialPort | null {
    return this.selectedWebSerialPort;
  }

  /**
   * Set the selected Web Serial port (e.g. from a PortItem).
   */
  setSelectedWebSerialPort(port: SerialPort | null): void {
    this.selectedWebSerialPort = port;
  }
}


export interface PortItem {
  port?: any,  // SerialPort object (browser) or string (Electron)
  name?: string,
  text?: string,
  type?: string,
  icon?: string,
  disabled?: boolean
}
