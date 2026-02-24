import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class SerialService {

  // 编译上传时，通过这里获取串口
  currentPort;

  constructor() { }

  isWebSerialSupported(): boolean {
    return 'serial' in navigator;
  }

  async getSerialPorts(): Promise<PortItem[]> {
    if (!this.isWebSerialSupported()) {
      console.warn('Web Serial API is not supported in this browser. Use Chrome or Edge.');
      return [];
    }

    try {
      const port = await (navigator as any).serial.requestPort();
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

  async getPairedPorts(): Promise<PortItem[]> {
    if (!this.isWebSerialSupported()) return [];

    try {
      const ports = await (navigator as any).serial.getPorts();
      return ports.map((port: any, index: number) => {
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
}


export interface PortItem {
  port?: any,  // SerialPort 对象（浏览器环境）或字符串（Electron 环境）
  name?: string,
  // boardName?: string,
  text?: string,
  type?: string,
  icon?: string,
  disabled?: boolean
}

