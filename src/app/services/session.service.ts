import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom } from 'rxjs';

const SESSION_TOKEN_KEY = 'aily_session_token';
const SESSION_ID_KEY = 'aily_session_id';

@Injectable({
  providedIn: 'root'
})
export class SessionService {
  private http = inject(HttpClient);

  private tokenSubject = new BehaviorSubject<string | null>(null);
  private sessionIdSubject = new BehaviorSubject<string | null>(null);
  private initializedSubject = new BehaviorSubject<boolean>(false);

  token$ = this.tokenSubject.asObservable();
  sessionId$ = this.sessionIdSubject.asObservable();
  initialized$ = this.initializedSubject.asObservable();

  get token(): string | null { return this.tokenSubject.value; }
  get sessionId(): string | null { return this.sessionIdSubject.value; }
  get isInitialized(): boolean { return this.initializedSubject.value; }

  /**
   * Initialize session. Called on app bootstrap.
   * Checks localStorage for existing token, creates new anonymous session if none.
   */
  async initialize(): Promise<void> {
    // Check for existing token in localStorage
    const existingToken = localStorage.getItem(SESSION_TOKEN_KEY);
    const existingId = localStorage.getItem(SESSION_ID_KEY);

    if (existingToken && existingId) {
      this.tokenSubject.next(existingToken);
      this.sessionIdSubject.next(existingId);
      this.initializedSubject.next(true);
      return;
    }

    // Create new anonymous session
    try {
      await this.createAnonymousSession();
    } catch (error) {
      console.error('[SessionService] Failed to create anonymous session:', error);
      // Still mark as initialized so the app can work (some features will be limited)
      this.initializedSubject.next(true);
    }
  }

  private async createAnonymousSession(): Promise<void> {
    // Call backend to create anonymous session
    // The backend API is proxied to localhost:3000 during dev, use relative URL
    const response = await firstValueFrom(
      this.http.post<{ token: string; anonId: string; expiresAt: string }>('/api/session', {})
    );

    this.tokenSubject.next(response.token);
    this.sessionIdSubject.next(response.anonId);

    localStorage.setItem(SESSION_TOKEN_KEY, response.token);
    localStorage.setItem(SESSION_ID_KEY, response.anonId);

    this.initializedSubject.next(true);
  }

  /**
   * Update token (e.g., after login upgrade from anonymous to authenticated)
   */
  updateToken(token: string, userId: string): void {
    this.tokenSubject.next(token);
    this.sessionIdSubject.next(userId);
    localStorage.setItem(SESSION_TOKEN_KEY, token);
    localStorage.setItem(SESSION_ID_KEY, userId);
  }

  /**
   * Clear session data (logout)
   */
  clearSession(): void {
    this.tokenSubject.next(null);
    this.sessionIdSubject.next(null);
    localStorage.removeItem(SESSION_TOKEN_KEY);
    localStorage.removeItem(SESSION_ID_KEY);
  }

  /**
   * Get current token synchronously (for interceptor)
   */
  getToken(): string | null {
    return this.token || localStorage.getItem(SESSION_TOKEN_KEY);
  }
}
