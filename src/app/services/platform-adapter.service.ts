import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/**
 * PlatformAdapterService replaces ElectronService for the web SaaS migration.
 * All file system, command execution, terminal, and native platform operations
 * are now routed through HTTP APIs and WebSockets instead of Electron IPC.
 */
@Injectable({
  providedIn: 'root',
})
export class PlatformAdapterService {
  readonly isElectron = false;
  readonly isWeb = true;

  private apiBase = environment.apiBaseUrl;

  constructor(private http: HttpClient) {}

  async init() {
    console.log('Running in web SaaS mode');
  }

  // ──── File Operations (via HTTP API) ────

  async readFile(projectId: string, filePath: string): Promise<string> {
    const res = await firstValueFrom(
      this.http.get<{ content: string }>(
        `${this.apiBase}/projects/${projectId}/files/${filePath}`,
      ),
    );
    return res.content;
  }

  async readDir(projectId: string, dirPath?: string): Promise<any> {
    return firstValueFrom(
      this.http.get(`${this.apiBase}/projects/${projectId}/files/tree`),
    );
  }

  async writeFile(projectId: string, filePath: string, content: string): Promise<void> {
    await firstValueFrom(
      this.http.put(
        `${this.apiBase}/projects/${projectId}/files/${filePath}`,
        { content },
      ),
    );
  }

  async deleteFile(projectId: string, filePath: string): Promise<void> {
    await firstValueFrom(
      this.http.delete(
        `${this.apiBase}/projects/${projectId}/files/${filePath}`,
      ),
    );
  }

  async exists(projectId: string, filePath: string): Promise<boolean> {
    try {
      await firstValueFrom(
        this.http.head(
          `${this.apiBase}/projects/${projectId}/files/${filePath}`,
        ),
      );
      return true;
    } catch {
      return false;
    }
  }

  async listFiles(projectId: string): Promise<any[]> {
    return firstValueFrom(
      this.http.get<any[]>(`${this.apiBase}/projects/${projectId}/files`),
    );
  }

  // ──── Path Operations (browser-compatible) ────

  pathJoin(...paths: string[]): string {
    return paths
      .map((p, i) => {
        if (i === 0) return p.replace(/\/+$/, '');
        return p.replace(/^\/+|\/+$/g, '');
      })
      .filter(Boolean)
      .join('/');
  }

  pathBasename(filePath: string): string {
    return filePath.split('/').pop() || '';
  }

  pathDirname(filePath: string): string {
    const parts = filePath.split('/');
    parts.pop();
    return parts.join('/') || '/';
  }

  pathExtname(filePath: string): string {
    const base = this.pathBasename(filePath);
    const idx = base.lastIndexOf('.');
    return idx > 0 ? base.slice(idx) : '';
  }

  // ──── URL / Navigation ────

  openUrl(url: string) {
    window.open(url, '_blank');
  }

  setTitle(title: string) {
    document.title = title;
  }

  openNewInstance(route: string, queryParams?: Record<string, string>) {
    let url = `${window.location.origin}/${route}`;
    if (queryParams) {
      const params = new URLSearchParams(queryParams).toString();
      url += `?${params}`;
    }
    window.open(url, '_blank');
  }

  // ──── Notifications ────

  async notify(title: string, body: string): Promise<{ success: boolean; error?: string }> {
    if (!('Notification' in window)) {
      return { success: false, error: 'Notifications not supported' };
    }

    if (Notification.permission === 'default') {
      await Notification.requestPermission();
    }

    if (Notification.permission === 'granted') {
      new Notification(title, { body });
      return { success: true };
    }

    return { success: false, error: 'Notification permission denied' };
  }

  async isNotificationSupported(): Promise<boolean> {
    return 'Notification' in window;
  }

  // ──── Window State ────

  isWindowFocused(): boolean {
    return document.hasFocus();
  }

  onWindowFocus(callback: () => void): () => void {
    window.addEventListener('focus', callback);
    return () => window.removeEventListener('focus', callback);
  }

  onWindowBlur(callback: () => void): () => void {
    window.addEventListener('blur', callback);
    return () => window.removeEventListener('blur', callback);
  }

  isWindowMaximized(): boolean {
    return false; // not applicable in web
  }

  isWindowFullScreen(): boolean {
    return !!document.fullscreenElement;
  }

  onWindowFullScreenChanged(callback: (isFullScreen: boolean) => void): () => void {
    const handler = () => callback(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }

  onWindowMaximizeChanged(_callback: (isMaximized: boolean) => void): () => void {
    return () => {}; // no-op in web
  }

  openByExplorer(_path: string) {
    // not applicable in web
    console.warn('openByExplorer not available in web mode');
  }

  sendRendererReady() {
    // no-op in web
  }

  async currentRegion(): Promise<string> {
    return ''; // will be determined by API server
  }

  // ──── Hash Utilities ────

  async calculateHash(content: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(content);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async calculateFileHash(projectId: string, filePath: string): Promise<string> {
    const content = await this.readFile(projectId, filePath);
    return this.calculateHash(content);
  }

  // ──── Compile Operations ────

  async compile(projectId: string, boardName: string, boardFqbn?: string) {
    return firstValueFrom(
      this.http.post<any>(`${this.apiBase}/compile`, {
        projectId,
        boardName,
        boardFqbn,
      }),
    );
  }

  async getCompileStatus(jobId: string) {
    return firstValueFrom(
      this.http.get<any>(`${this.apiBase}/compile/${jobId}`),
    );
  }

  async getCompileBinary(jobId: string) {
    return firstValueFrom(
      this.http.get<any>(`${this.apiBase}/compile/${jobId}/binary`),
    );
  }

  // ──── Config Operations ────

  async getBoards() {
    return firstValueFrom(
      this.http.get<any[]>(`${this.apiBase}/config/boards`),
    );
  }

  async getLibraries() {
    return firstValueFrom(
      this.http.get<any[]>(`${this.apiBase}/config/libraries`),
    );
  }

  async getPreferences() {
    return firstValueFrom(
      this.http.get<any>(`${this.apiBase}/config/preferences`),
    );
  }

  async updatePreferences(prefs: Record<string, any>) {
    return firstValueFrom(
      this.http.put<any>(`${this.apiBase}/config/preferences`, prefs),
    );
  }

  // ──── Project Operations ────

  async getProjects() {
    return firstValueFrom(
      this.http.get<any[]>(`${this.apiBase}/projects`),
    );
  }

  async getProject(projectId: string) {
    return firstValueFrom(
      this.http.get<any>(`${this.apiBase}/projects/${projectId}`),
    );
  }

  async createProject(data: { name: string; boardName: string; [key: string]: any }) {
    return firstValueFrom(
      this.http.post<any>(`${this.apiBase}/projects`, data),
    );
  }

  async updateProject(projectId: string, data: Record<string, any>) {
    return firstValueFrom(
      this.http.put<any>(`${this.apiBase}/projects/${projectId}`, data),
    );
  }

  async deleteProject(projectId: string) {
    return firstValueFrom(
      this.http.delete(`${this.apiBase}/projects/${projectId}`),
    );
  }
}
