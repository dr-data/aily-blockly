export interface SimulatorBoardConfig {
  type: 'wokwi' | 'makecode' | 'none';
  boardId?: string;
  makecodeTarget?: string;
  embedUrl?: string;
  defaultParts?: string[];
}

export const SIMULATOR_BOARD_MAP: Record<string, SimulatorBoardConfig> = {
  // Arduino boards
  'arduino': {
    type: 'wokwi',
    boardId: 'arduino-uno',
    embedUrl: 'https://wokwi.com/projects/new/arduino-uno',
  },
  'arduino_uno': {
    type: 'wokwi',
    boardId: 'arduino-uno',
    embedUrl: 'https://wokwi.com/projects/new/arduino-uno',
  },
  'arduino_mega': {
    type: 'wokwi',
    boardId: 'arduino-mega',
    embedUrl: 'https://wokwi.com/projects/new/arduino-mega',
  },
  'arduino_nano': {
    type: 'wokwi',
    boardId: 'arduino-nano',
    embedUrl: 'https://wokwi.com/projects/new/arduino-nano',
  },
  'arduino_leonardo': {
    type: 'wokwi',
    boardId: 'arduino-leonardo',
    embedUrl: 'https://wokwi.com/projects/new/arduino-uno',
  },

  // ESP32 boards
  'esp32': {
    type: 'wokwi',
    boardId: 'esp32-devkit-v1',
    embedUrl: 'https://wokwi.com/projects/new/esp32',
  },
  'esp32s3': {
    type: 'wokwi',
    boardId: 'esp32-s3-devkitc-1',
    embedUrl: 'https://wokwi.com/projects/new/esp32',
  },
  'esp32c3': {
    type: 'wokwi',
    boardId: 'esp32-c3-devkitm-1',
    embedUrl: 'https://wokwi.com/projects/new/esp32',
  },
  'esp32s2': {
    type: 'wokwi',
    boardId: 'esp32-s2-devkitm-1',
    embedUrl: 'https://wokwi.com/projects/new/esp32',
  },

  // micro:bit
  'microbit': {
    type: 'makecode',
    makecodeTarget: 'microbit',
    embedUrl: 'https://makecode.microbit.org/---run',
  },
  'microbit_v2': {
    type: 'makecode',
    makecodeTarget: 'microbit',
    embedUrl: 'https://makecode.microbit.org/---run',
  },
};

/**
 * Look up simulator configuration for a given board name.
 * Normalises the name to lowercase with underscores so that
 * "Arduino Uno", "arduino-uno" and "arduino_uno" all resolve.
 */
export function getSimulatorConfig(boardName: string): SimulatorBoardConfig {
  const normalised = (boardName ?? '').toLowerCase().replace(/[- ]/g, '_');
  return SIMULATOR_BOARD_MAP[normalised] || { type: 'none' };
}
