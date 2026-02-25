import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ExampleProject {
  id: string;
  slug: string;
  name: string;
  description?: string;
  boardName: string;
  category?: string;
  difficulty?: string;
  thumbnailUrl?: string;
  featured: boolean;
  sortOrder: number;
}

export interface SharedProject {
  id: string;
  shortId: string;
  name: string;
  boardName: string;
  description?: string;
  visibility: string;
  forkCount: number;
  viewCount: number;
  createdAt: string;
  files?: any[];
}

@Injectable({ providedIn: 'root' })
export class ShareService {
  private http = inject(HttpClient);

  // ========== Gallery / Examples ==========

  getExamples(filters?: { board?: string; category?: string; difficulty?: string }): Observable<ExampleProject[]> {
    const params: any = {};
    if (filters?.board) params.board = filters.board;
    if (filters?.category) params.category = filters.category;
    if (filters?.difficulty) params.difficulty = filters.difficulty;
    return this.http.get<ExampleProject[]>('/api/gallery', { params });
  }

  getFeaturedExamples(): Observable<ExampleProject[]> {
    return this.http.get<ExampleProject[]>('/api/gallery/featured');
  }

  getExample(slug: string): Observable<ExampleProject> {
    return this.http.get<ExampleProject>(`/api/gallery/${slug}`);
  }

  cloneExample(slug: string): Observable<any> {
    return this.http.post(`/api/gallery/${slug}/clone`, {});
  }

  // ========== Sharing ==========

  getSharedProject(shareId: string): Observable<SharedProject> {
    return this.http.get<SharedProject>(`/api/projects/s/${shareId}`);
  }

  forkProject(projectId: string): Observable<any> {
    return this.http.post(`/api/projects/${projectId}/fork`, {});
  }

  updateVisibility(projectId: string, visibility: string): Observable<any> {
    return this.http.patch(`/api/projects/${projectId}/visibility`, { visibility });
  }

  createShareLink(projectId: string): string {
    return `${window.location.origin}/p/${projectId}`;
  }
}
