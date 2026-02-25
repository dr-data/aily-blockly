import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, throwError, from } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { API } from '../configs/api.config';
import { SessionService } from './session.service';

export interface CommonResponse {
  status: number;
  message: string;
  data?: any;
}

export interface LoginRequest {
  username: string;
  password: string;
  altcha?: string;
}

export interface LoginResponse {
  status: number;
  message: string;
  data?: {
    access_token: string;
    refresh_token?: string;
    token_type: "bearer";
    user?: {
      id: string;
      email?: string;
      phone?: string;
      nickname?: string;
      groups?: string[];
    };
  };
}

export interface RegisterRequest {
  username: string;
  password: string;
  email: string;
}

export interface SSOTokenResponse {
  sso_token: string;
  expires_in: number;
  target_url: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly TOKEN_KEY = 'aily_user_token';
  private readonly REFRESH_TOKEN_KEY = 'aily_refresh_token';
  private readonly USER_INFO_KEY = 'aily_user_info';

  private http = inject(HttpClient);
  private sessionService = inject(SessionService);

  private isLoggedInSubject = new BehaviorSubject<boolean>(false);
  public isLoggedIn$ = this.isLoggedInSubject.asObservable();

  private userInfoSubject = new BehaviorSubject<any>(null);
  public userInfo$ = this.userInfoSubject.asObservable();

  showUser = new BehaviorSubject<any>(null);

  constructor() {
  }

  /**
   * Initialize auth state - should be called after SessionService is initialized
   */
  async initializeAuth(): Promise<void> {
    try {
      const token = await this.getToken2();

      if (token) {
        setTimeout(() => {
          this.getMe(token).then(userInfo => {
            if (userInfo) {
              this.userInfoSubject.next(userInfo);
              this.isLoggedInSubject.next(true);
            } else {
              this.isLoggedInSubject.next(false);
            }
          }).catch(error => {
            this.isLoggedInSubject.next(false);
          });
        }, 0);
      }
    } catch (error) {
      await this.clearAuthData();
    }
  }

  /**
   * User login
   */
  login(loginData: LoginRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(API.login, { ...loginData, device_id: 'pc' }).pipe(
      map((response) => {
        if (response.status === 200 && response.data) {
          this.saveToken2(response.data.access_token);
          if (response.data.refresh_token) {
            this.saveRefreshToken(response.data.refresh_token);
          }
          this.getMe(response.data.access_token);
          this.isLoggedInSubject.next(true);
        } else {
          this.isLoggedInSubject.next(false);
        }
        return response;
      }),
      catchError(this.handleError)
    );
  }

  /**
   * User registration
   */
  register(registerData: RegisterRequest): Observable<any> {
    return this.http.post(API.register, registerData).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Send email verification code
   */
  sendEmailCode(email: string, altcha: string): Observable<CommonResponse> {
    return this.http.post<CommonResponse>(API.sendEmailCode, { email, altcha, device_id: 'pc' }).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Login by email verification code
   */
  loginByEmail(email: string, code: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(API.loginByEmail, { email, code, device_id: 'pc' }).pipe(
      map((response) => {
        if (response.status === 200 && response.data) {
          this.saveToken2(response.data.access_token);
          if (response.data.refresh_token) {
            this.saveRefreshToken(response.data.refresh_token);
          }
          this.getMe(response.data.access_token);
          this.isLoggedInSubject.next(true);
        } else {
          this.isLoggedInSubject.next(false);
        }
        return response;
      }),
      catchError(this.handleError)
    );
  }

  /**
   * User logout
   */
  async logout(): Promise<void> {
    try {
      const token = await this.getToken2();
      if (token) {
        this.http.get<CommonResponse>(API.logout, {
          headers: { Authorization: `Bearer ${token}` }
        }).subscribe({
          error: (error) => console.warn('Server logout failed')
        });
      }
    } catch (error) {
      console.error('Error during logout:', error);
    } finally {
      await this.clearAuthData();
    }
  }

  /**
   * Verify if token is valid
   */
  private verifyToken(token: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.http.post<CommonResponse>(API.verifyToken, {}, {
        headers: { Authorization: `Bearer ${token}` }
      }).subscribe({
        next: (response) => resolve(response.data.valid || false),
        error: () => resolve(false)
      });
    });
  }

  /**
   * Get current user info
   */
  private getMe(token: string): Promise<any> {
    return new Promise((resolve, reject) => {
      this.http.get<CommonResponse>(API.me, {
        headers: { Authorization: `Bearer ${token}` }
      }).subscribe({
        next: (response) => {
          if (response.status === 200 && response.data) {
            this.userInfoSubject.next(response.data);
            resolve(response.data);
          } else {
            console.warn('Failed to get user info:', response);
            reject(null);
          }
        },
        error: (error) => reject(error)
      });
    });
  }

  async refreshMe() {
    const token = await this.getToken2();
    if (!token) {
      return;
    }
    return this.http.get<CommonResponse>(API.me).subscribe((res) => {
      if (res.status === 200 && res.data) {
        this.userInfoSubject.next(res.data);
      };
    });
  }

  /**
   * Change user nickname
   */
  async changeNickname(newNickname: string) {
    return this.http.post<CommonResponse>(API.changeNickname, { nickname: newNickname });
  }

  /**
   * Save auth token to localStorage.
   * Falls back to SessionService token for anonymous access.
   */
  async saveToken2(token: string): Promise<void> {
    try {
      localStorage.setItem('aily_auth_token', token);
    } catch (error) {
      console.error('Failed to save token:', error);
      throw error;
    }
  }

  /**
   * Get auth token. Returns real auth token if available,
   * otherwise returns null (caller can fall back to SessionService).
   */
  async getToken2(): Promise<string | null> {
    try {
      const authToken = localStorage.getItem('aily_auth_token');
      if (authToken) {
        return authToken;
      }
      // Fall back to session token for anonymous access
      return this.sessionService.getToken();
    } catch (error) {
      console.error('Failed to get token:', error);
      return null;
    }
  }

  /**
   * Remove auth token from localStorage
   */
  async clearAuthDataFile(): Promise<void> {
    try {
      localStorage.removeItem('aily_auth_token');
    } catch (error) {
      console.error('Failed to clear auth data:', error);
    }
  }

  /**
   * Save refresh token
   */
  private async saveRefreshToken(refreshToken: string): Promise<void> {
    try {
      localStorage.setItem(this.REFRESH_TOKEN_KEY, refreshToken);
    } catch (error) {
      console.error('Failed to save refresh token:', error);
    }
  }

  /**
   * Get refresh token
   */
  private async getRefreshToken(): Promise<string | null> {
    try {
      return localStorage.getItem(this.REFRESH_TOKEN_KEY);
    } catch (error) {
      console.error('Failed to get refresh token:', error);
      return null;
    }
  }

  /**
   * Save user info
   */
  private async saveUserInfo(userInfo: any): Promise<void> {
    try {
      localStorage.setItem(this.USER_INFO_KEY, JSON.stringify(userInfo));
    } catch (error) {
      console.log('Failed to save user info:', error);
    }
  }

  /**
   * Get user info
   */
  private async getUserInfo(): Promise<any> {
    try {
      const storedData = localStorage.getItem(this.USER_INFO_KEY);
      if (!storedData) return null;
      return JSON.parse(storedData);
    } catch (error) {
      console.error('Failed to get user info:', error);
      return null;
    }
  }

  /**
   * Refresh auth token
   */
  async refreshAuthToken(): Promise<boolean> {
    try {
      const refreshToken = await this.getRefreshToken();
      if (!refreshToken) return false;

      const response = await this.http.post<CommonResponse>(
        API.refreshToken,
        { refreshToken }
      ).toPromise();

      if (response?.data?.token) {
        await this.saveToken2(response.data.token);
        if (response.data.refreshToken) {
          await this.saveRefreshToken(response.data.refreshToken);
        }
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to refresh token:', error);
      return false;
    }
  }

  /**
   * Clear all auth data
   */
  private async clearAuthData(): Promise<void> {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.REFRESH_TOKEN_KEY);
    localStorage.removeItem(this.USER_INFO_KEY);
    this.clearAuthDataFile();
    this.isLoggedInSubject.next(false);
    this.userInfoSubject.next(null);
  }

  /**
   * Get current login state
   */
  get isAuthenticated(): boolean {
    return this.isLoggedInSubject.value;
  }

  /**
   * Get current user info
   */
  get currentUser(): any {
    return this.userInfoSubject.value;
  }

  /**
   * Check and sync auth status (for component use)
   */
  async checkAndSyncAuthStatus(): Promise<boolean> {
    // In web mode, just check if we have a valid token
    const token = await this.getToken2();
    if (token && !this.isAuthenticated) {
      try {
        const userInfo = await this.getMe(token);
        if (userInfo) {
          this.userInfoSubject.next(userInfo);
          this.isLoggedInSubject.next(true);
        }
      } catch (error) {
        // Token may have expired
        await this.clearAuthDataFile();
      }
    } else if (!token && this.isAuthenticated) {
      await this.clearAuthData();
    }
    return this.isAuthenticated;
  }

  /**
   * Start GitHub OAuth flow
   */
  startGitHubOAuth(): Observable<{ authorization_url: string; state: string }> {
    const state = this.generateOAuthState();

    const redirectUri = window.location.origin + '/auth/callback';

    const requestData = {
      redirect_uri: redirectUri,
      state: state,
      device_id: 'pc'
    };

    return this.http.post<CommonResponse>(API.githubBrowserAuthorize, requestData).pipe(
      map(response => {
        if (response.status === 200 && response.data?.authorization_url) {
          return {
            authorization_url: response.data.authorization_url,
            state: state
          };
        }
        throw new Error(response.message || 'Failed to get authorization URL');
      }),
      catchError(this.handleError)
    );
  }

  /**
   * GitHub OAuth state management
   */
  private oauthState: { state: string; timestamp: number } | null = null;
  private readonly OAUTH_TIMEOUT = 5 * 60 * 1000; // 5 minutes

  /**
   * Generate and store OAuth state
   */
  generateOAuthState(): string {
    const state = crypto.randomUUID();
    this.oauthState = { state, timestamp: Date.now() };

    // Persist to localStorage for cross-tab validation
    localStorage.setItem('aily_oauth_state', JSON.stringify({ state, timestamp: Date.now() }));

    return state;
  }

  /**
   * Validate OAuth state
   */
  async validateOAuthState(state: string): Promise<boolean> {
    // Check in-memory state first (same tab)
    if (this.oauthState && this.oauthState.state === state) {
      if (Date.now() - this.oauthState.timestamp <= this.OAUTH_TIMEOUT) {
        return true;
      }
    }

    // Check localStorage (cross-tab validation)
    const stored = localStorage.getItem('aily_oauth_state');
    if (stored) {
      try {
        const fileState = JSON.parse(stored);
        if (fileState && fileState.state === state) {
          if (Date.now() - fileState.timestamp <= this.OAUTH_TIMEOUT) {
            return true;
          } else {
            localStorage.removeItem('aily_oauth_state');
          }
        }
      } catch {
        // ignore parse errors
      }
    }

    return false;
  }

  /**
   * Clear OAuth state
   */
  clearOAuthState(): void {
    this.oauthState = null;
    localStorage.removeItem('aily_oauth_state');
  }

  /**
   * GitHub token exchange
   */
  exchangeGitHubToken(code: string, state: string): Observable<any> {
    const requestData = {
      code: code,
      state: state,
      device_id: 'pc'
    };

    return this.http.post<CommonResponse>(API.githubTokenExchange, requestData).pipe(
      map(response => {
        if (response.status === 200 && response.data) {
          return response.data;
        }
        throw new Error(response.message || 'Network timeout, please retry');
      }),
      catchError(this.handleError)
    );
  }

  /**
   * Handle OAuth callback
   */
  async handleOAuthCallback(callbackData: {
    code?: string;
    state?: string;
    error?: string;
    error_description?: string;
  }): Promise<{ success: boolean; data?: any; error?: string; message?: string }> {
    try {
      if (callbackData.error) {
        this.clearOAuthState();
        return {
          success: false,
          error: callbackData.error,
          message: callbackData.error_description || 'Authorization failed'
        };
      }

      if (!callbackData.code || !callbackData.state) {
        this.clearOAuthState();
        return {
          success: false,
          error: 'missing_parameters',
          message: 'Missing required parameters'
        };
      }

      const isValidState = await this.validateOAuthState(callbackData.state);
      if (!isValidState) {
        return {
          success: false,
          error: 'invalid_state',
          message: 'Invalid state parameter or request has timed out'
        };
      }

      const tokenData = await this.exchangeGitHubToken(callbackData.code, callbackData.state).toPromise();

      this.clearOAuthState();

      await this.handleGitHubOAuthSuccess(tokenData);

      return {
        success: true,
        data: tokenData
      };

    } catch (error) {
      this.clearOAuthState();
      return {
        success: false,
        error: 'callback_processing_failed',
        message: error instanceof Error ? error.message : 'Failed to process callback'
      };
    }
  }

  /**
   * GitHub OAuth login success handler
   */
  async handleGitHubOAuthSuccess(data: { access_token: string; user?: any }): Promise<void> {
    try {
      await this.saveToken2(data.access_token);
      if (data.user) {
        await this.saveUserInfo(data.user);
        this.userInfoSubject.next(data.user);
      }
      this.isLoggedInSubject.next(true);
    } catch (error) {
      console.error('Failed to handle GitHub OAuth success data:', error);
      throw error;
    }
  }

  /**
   * Get WeChat QR code for scanning
   */
  getWeChatQrcode(): Observable<CommonResponse & { data: { ticket: string; qrcode_url: string; expires_in: number } }> {
    return this.http.get<CommonResponse & { data: { ticket: string; qrcode_url: string; expires_in: number } }>(API.wechatQrcode).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * Check WeChat scan status
   */
  checkWeChatStatus(ticket: string): Observable<CommonResponse & { data: { status: string; access_token?: string; refresh_token?: string; token_type?: string; is_new_user?: boolean; user?: any; message?: string } }> {
    return this.http.get<CommonResponse & { data: { status: string; access_token?: string; refresh_token?: string; token_type?: string; is_new_user?: boolean; user?: any; message?: string } }>(
      API.wechatCheck,
      { params: { ticket } }
    ).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * WeChat OAuth login success handler
   */
  async handleWeChatOAuthSuccess(data: { access_token: string; refresh_token?: string; user?: any }): Promise<void> {
    try {
      await this.saveToken2(data.access_token);
      if (data.refresh_token) {
        await this.saveRefreshToken(data.refresh_token);
      }
      if (data.user) {
        await this.saveUserInfo(data.user);
        this.userInfoSubject.next(data.user);
      }
      this.isLoggedInSubject.next(true);
    } catch (error) {
      console.error('Failed to handle WeChat OAuth success data:', error);
      throw error;
    }
  }

  /**
   * Generate SSO Token (for desktop-to-web login transfer)
   */
  generateSSOToken(targetUrl?: string): Observable<SSOTokenResponse> {
    return from(this.getToken2()).pipe(
      switchMap(token => {
        if (!token) {
          return throwError(() => new Error('User not logged in'));
        }

        const requestBody: any = {
          target_type: 'console',
        };
        if (targetUrl) {
          requestBody.target_url = targetUrl;
        }

        return this.http.post<CommonResponse>(API.ssoGenerate, requestBody, {
          headers: { Authorization: `Bearer ${token}` }
        }).pipe(
          map((response) => {
            if (response.status === 200 && response.data) {
              return {
                sso_token: response.data.sso_token,
                expires_in: response.data.expires_in,
                target_url: response.data.target_url
              };
            }
            throw new Error(response.message || 'Failed to generate SSO Token');
          }),
          catchError((error) => {
            console.error('Failed to generate SSO Token:', error);
            return throwError(() => error);
          })
        );
      })
    );
  }

  /**
   * Cleanup on service destroy
   */
  destroy(): void {
    // No file watchers to clean up in web mode
  }

  /**
   * Error handler
   */
  private handleError(error: any): Observable<never> {
    console.error('Auth service error:', error);
    return throwError(() => error);
  }
}
