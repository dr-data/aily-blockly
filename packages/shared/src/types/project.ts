export interface ProjectDto {
  id: string;
  name: string;
  nickname?: string;
  boardName: string;
  devMode?: string;
  framework?: string;
  packageJson?: Record<string, unknown>;
  storageKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectDto {
  name: string;
  nickname?: string;
  boardName: string;
  devMode?: string;
  framework?: string;
  packageJson?: Record<string, unknown>;
}

export interface UpdateProjectDto {
  name?: string;
  nickname?: string;
  boardName?: string;
  devMode?: string;
  framework?: string;
  packageJson?: Record<string, unknown>;
}

export interface ProjectFileDto {
  id: string;
  projectId: string;
  filePath: string;
  s3Key: string;
  contentHash?: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectFileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size?: number;
  children?: ProjectFileTreeNode[];
}
