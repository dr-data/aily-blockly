import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ElectronService {
  readonly isElectron = false;

  constructor() { }

  async init() {
    console.log('Running in browser (web-only mode)');
  }

  readFile(_filePath: string): string {
    console.warn('readFile is not available in web mode');
    return '';
  }

  readDir(_dirPath: string): any[] {
    console.warn('readDir is not available in web mode');
    return [];
  }

  writeFile(_filePath: string, _content: string): void {
    console.warn('writeFile is not available in web mode');
  }

  deleteFile(_filePath: string): void {
    console.warn('deleteFile is not available in web mode');
  }

  deleteDir(_dirPath: string): void {
    console.warn('deleteDir is not available in web mode');
  }

  delete(_path: string): void {
    console.warn('delete is not available in web mode');
  }

  exists(_path: string): boolean {
    return false;
  }

  isDirectory(_path: string): boolean {
    return false;
  }

  isFile(_path: string): boolean {
    return false;
  }

  pathJoin(...paths: string[]): string {
    return paths.join('/');
  }

  openUrl(url: string): void {
    window.open(url, '_blank');
  }

  setTitle(title: string): void {
    document.title = title;
  }

  openNewInStance(route: string, queryParams: Record<string, string> = null): void {
    const url = queryParams ? `${route}?${new URLSearchParams(queryParams).toString()}` : route;
    window.open(url, '_blank');
  }

  async notify(title: string, body: string, _options?: {
    icon?: string;
    silent?: boolean;
    timeoutType?: 'default' | 'never';
    urgency?: 'normal' | 'critical' | 'low';
  }): Promise<{ success: boolean; error?: string }> {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        await Notification.requestPermission();
      }
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
        return { success: true };
      }
    }
    return { success: false, error: 'Notifications not supported or denied' };
  }

  async isNotificationSupported(): Promise<boolean> {
    return 'Notification' in window;
  }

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
    return false;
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
    return () => {};
  }

  openByExplorer(_path: string): void {
    console.warn('openByExplorer is not available in web mode');
  }

  sendRendererReady(): void {
    // no-op in web mode
  }

  async currentRegion(): Promise<string> {
    return '';
  }

  async calculateHash(content: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(content);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async calculateFileHash(_filePath: string): Promise<string> {
    console.warn('calculateFileHash is not available in web mode');
    return '';
  }
}
