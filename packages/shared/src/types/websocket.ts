// Terminal WebSocket events
export interface TerminalCreateEvent {
  cols: number;
  rows: number;
  cwd?: string;
}

export interface TerminalInputEvent {
  sessionId: string;
  data: string;
}

export interface TerminalOutputEvent {
  sessionId: string;
  data: string;
}

export interface TerminalResizeEvent {
  sessionId: string;
  cols: number;
  rows: number;
}

export interface TerminalCloseEvent {
  sessionId: string;
}

export interface TerminalSessionInfo {
  sessionId: string;
  pid: number;
  cols: number;
  rows: number;
}

// Compile WebSocket events
export interface CompileSubscribeEvent {
  jobId: string;
}

export interface CompileOutputEvent {
  jobId: string;
  type: 'stdout' | 'stderr' | 'status';
  data: string;
  timestamp: string;
}

export interface CompileCompleteEvent {
  jobId: string;
  success: boolean;
  binaryUrl?: string;
  error?: string;
  duration: number;
}

// WebSocket event names
export const WS_EVENTS = {
  TERMINAL: {
    CREATE: 'terminal:create',
    INPUT: 'terminal:input',
    OUTPUT: 'terminal:output',
    RESIZE: 'terminal:resize',
    CLOSE: 'terminal:close',
    CREATED: 'terminal:created',
    ERROR: 'terminal:error',
  },
  COMPILE: {
    SUBSCRIBE: 'compile:subscribe',
    OUTPUT: 'compile:output',
    COMPLETE: 'compile:complete',
    ERROR: 'compile:error',
  },
} as const;
