import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ConfigApiService {
  constructor(private prisma: PrismaService) {}

  getBoards() {
    return [
      {
        name: 'ESP32',
        fqbn: 'esp32:esp32:esp32',
        platform: 'esp32',
        variants: [
          { name: 'ESP32 Dev Module', fqbn: 'esp32:esp32:esp32' },
          { name: 'ESP32-S3 Dev Module', fqbn: 'esp32:esp32:esp32s3' },
          { name: 'ESP32-C3 Dev Module', fqbn: 'esp32:esp32:esp32c3' },
        ],
      },
      {
        name: 'STM32',
        fqbn: 'STMicroelectronics:stm32:GenF4',
        platform: 'stm32',
        variants: [
          { name: 'STM32F401', fqbn: 'STMicroelectronics:stm32:GenF4:pnum=BLACKPILL_F401CC' },
          { name: 'STM32F411', fqbn: 'STMicroelectronics:stm32:GenF4:pnum=BLACKPILL_F411CE' },
        ],
      },
      {
        name: 'nRF5',
        fqbn: 'sandeepmistry:nRF5:Generic_nRF52832',
        platform: 'nrf5',
        variants: [
          { name: 'nRF52832', fqbn: 'sandeepmistry:nRF5:Generic_nRF52832' },
          { name: 'nRF52840', fqbn: 'sandeepmistry:nRF5:Generic_nRF52840' },
        ],
      },
      {
        name: 'micro:bit',
        fqbn: 'microbit:nrf51822',
        platform: 'microbit',
        variants: [
          { name: 'micro:bit v1', fqbn: 'microbit:nrf51822' },
          { name: 'micro:bit v2', fqbn: 'microbit:nrf52833' },
        ],
      },
    ];
  }

  getLibraries() {
    return [
      { name: 'WiFi', version: '2.0.0', installed: true },
      { name: 'Wire', version: '2.0.0', installed: true },
      { name: 'SPI', version: '2.0.0', installed: true },
      { name: 'ArduinoJson', version: '7.0.0', installed: true },
      { name: 'Adafruit NeoPixel', version: '1.12.0', installed: true },
      { name: 'DHT sensor library', version: '1.4.6', installed: true },
      { name: 'Servo', version: '1.2.1', installed: true },
    ];
  }

  async getPreferences() {
    let prefs = await this.prisma.userPreferences.findFirst();
    if (!prefs) {
      prefs = await this.prisma.userPreferences.create({
        data: {
          theme: 'light',
          locale: 'en',
          blocklyRenderer: 'zelos',
        },
      });
    }
    return prefs;
  }

  async updatePreferences(data: {
    theme?: string;
    locale?: string;
    blocklyRenderer?: string;
    serialConfig?: any;
    editorConfig?: any;
  }) {
    const prefs = await this.getPreferences();
    return this.prisma.userPreferences.update({
      where: { id: prefs.id },
      data,
    });
  }
}
