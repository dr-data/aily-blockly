import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';

export interface CloudProject {
  id: string;
  shortId?: string;
  name: string;
  nickname?: string;
  boardName: string;
  devMode?: string;
  framework?: string;
  description?: string;
  visibility?: string;
  forkCount?: number;
  viewCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CloudFile {
  id: string;
  filePath: string;
  size: number;
  updatedAt: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: FileTreeNode[];
  size?: number;
}

@Injectable({
  providedIn: 'root'
})
export class CloudProjectService {
  private http = inject(HttpClient);

  private currentProjectSubject = new BehaviorSubject<CloudProject | null>(null);
  currentProject$ = this.currentProjectSubject.asObservable();

  get currentProject(): CloudProject | null { return this.currentProjectSubject.value; }

  // Base URL for the NestJS backend API (proxied in dev)
  private readonly apiBase = '/api';

  // ========== Project CRUD ==========

  listProjects(): Observable<CloudProject[]> {
    return this.http.get<CloudProject[]>(`${this.apiBase}/projects`);
  }

  getProject(id: string): Observable<CloudProject> {
    return this.http.get<CloudProject>(`${this.apiBase}/projects/${id}`);
  }

  createProject(data: {
    name: string;
    boardName: string;
    devMode?: string;
    framework?: string;
    description?: string;
  }): Observable<CloudProject> {
    return this.http.post<CloudProject>(`${this.apiBase}/projects`, data);
  }

  updateProject(id: string, data: Partial<CloudProject>): Observable<CloudProject> {
    return this.http.patch<CloudProject>(`${this.apiBase}/projects/${id}`, data);
  }

  deleteProject(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiBase}/projects/${id}`);
  }

  // ========== File Operations ==========

  getFileTree(projectId: string): Observable<FileTreeNode[]> {
    return this.http.get<FileTreeNode[]>(`${this.apiBase}/files/${projectId}/tree`);
  }

  readFile(projectId: string, filePath: string): Observable<string> {
    return this.http.get(`${this.apiBase}/files/${projectId}/content`, {
      params: { path: filePath },
      responseType: 'text'
    });
  }

  writeFile(projectId: string, filePath: string, content: string): Observable<CloudFile> {
    return this.http.put<CloudFile>(`${this.apiBase}/files/${projectId}/content`, {
      path: filePath,
      content: content
    });
  }

  deleteFile(projectId: string, filePath: string): Observable<void> {
    return this.http.delete<void>(`${this.apiBase}/files/${projectId}`, {
      params: { path: filePath }
    });
  }

  // ========== Current Project Management ==========

  setCurrentProject(project: CloudProject | null): void {
    this.currentProjectSubject.next(project);
  }

  async openProject(id: string): Promise<CloudProject> {
    const project = await this.http.get<CloudProject>(`${this.apiBase}/projects/${id}`).toPromise();
    this.currentProjectSubject.next(project!);
    return project!;
  }

  closeProject(): void {
    this.currentProjectSubject.next(null);
  }
}
