import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ProjectVersion {
  id: string;
  projectId: string;
  version: number;
  label?: string;
  trigger: 'AUTO_SAVE' | 'MANUAL' | 'PRE_COMPILE';
  size: number;
  createdAt: string;
}

export interface VersionListResponse {
  versions: ProjectVersion[];
  total: number;
}

@Injectable({ providedIn: 'root' })
export class VersionHistoryService {
  private http = inject(HttpClient);

  listVersions(projectId: string, offset = 0, limit = 50): Observable<VersionListResponse> {
    return this.http.get<VersionListResponse>(
      `/api/projects/${projectId}/versions`,
      { params: { offset: offset.toString(), limit: limit.toString() } },
    );
  }

  createVersion(projectId: string, label?: string, trigger?: string): Observable<ProjectVersion> {
    return this.http.post<ProjectVersion>(
      `/api/projects/${projectId}/versions`,
      { label, trigger },
    );
  }

  restoreVersion(projectId: string, versionId: string): Observable<{ restored: boolean; fileCount: number }> {
    return this.http.post<{ restored: boolean; fileCount: number }>(
      `/api/projects/${projectId}/versions/${versionId}/restore`,
      {},
    );
  }

  deleteVersion(projectId: string, versionId: string): Observable<{ deleted: boolean }> {
    return this.http.delete<{ deleted: boolean }>(
      `/api/projects/${projectId}/versions/${versionId}`,
    );
  }
}
