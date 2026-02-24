export type CompilationStatus =
  | 'QUEUED'
  | 'STARTED'
  | 'COMPILING'
  | 'UPLOADING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export interface CompileRequestDto {
  projectId: string;
  boardName: string;
  boardFqbn?: string;
}

export interface CompilationJobDto {
  id: string;
  projectId: string;
  status: CompilationStatus;
  boardName: string;
  boardFqbn?: string;
  outputKey?: string;
  log?: string;
  error?: string;
  startedAt?: string;
  endedAt?: string;
  createdAt: string;
}

export interface CompileProgressEvent {
  jobId: string;
  status: CompilationStatus;
  message?: string;
  progress?: number;
  timestamp: string;
}

export interface CompileBinaryInfo {
  jobId: string;
  downloadUrl: string;
  fileName: string;
  size: number;
  boardName: string;
}
