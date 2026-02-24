export interface BoardConfig {
  name: string;
  fqbn: string;
  platform: string;
  variants?: BoardVariant[];
}

export interface BoardVariant {
  name: string;
  fqbn: string;
  pins?: Record<string, number>;
}

export interface LibraryInfo {
  name: string;
  version: string;
  author?: string;
  description?: string;
  installed: boolean;
}

export interface UserPreferencesDto {
  id: string;
  theme: string;
  locale: string;
  blocklyRenderer: string;
  serialConfig?: SerialConfig;
  editorConfig?: EditorConfig;
}

export interface UpdatePreferencesDto {
  theme?: string;
  locale?: string;
  blocklyRenderer?: string;
  serialConfig?: SerialConfig;
  editorConfig?: EditorConfig;
}

export interface SerialConfig {
  baudRate: number;
  dataBits?: number;
  stopBits?: number;
  parity?: string;
  flowControl?: string;
}

export interface EditorConfig {
  fontSize?: number;
  tabSize?: number;
  wordWrap?: boolean;
  minimap?: boolean;
  theme?: string;
}
