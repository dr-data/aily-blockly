import { inject } from '@angular/core';
import { HttpInterceptorFn, HttpRequest, HttpHandlerFn, HttpEvent, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError, catchError, from, switchMap, shareReplay, finalize } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { SessionService } from '../services/session.service';
import { API } from '../configs/api.config';

// Track 401 handling to prevent concurrent refresh attempts
let isRefreshing = false;
let refresh$: Observable<HttpEvent<any>> | null = null;

function shouldInterceptRequest(url: string): boolean {
  // Intercept requests to the external API server
  const apiUrls = Object.values(API);
  const matchesApi = apiUrls.some(apiUrl => url.startsWith(apiUrl));
  if (matchesApi) return true;

  // Also intercept requests to the NestJS backend (/api/ prefix)
  if (url.startsWith('/api/') || url.startsWith(window.location.origin + '/api/')) {
    return true;
  }

  return false;
}

export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<any>, next: HttpHandlerFn): Observable<HttpEvent<any>> => {
  const authService = inject(AuthService);
  const sessionService = inject(SessionService);

  if (!shouldInterceptRequest(req.url)) {
    return next(req);
  }

  return from(addTokenHeader(req, authService, sessionService)).pipe(
    switchMap(request => next(request)),
    catchError(error => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !req.url.includes('auth/login') &&
        !req.url.includes('auth/refresh') &&
        !req.url.includes('/api/session') // Don't retry session creation
      ) {
        return handle401Error(req, next, authService, sessionService);
      }
      return throwError(() => error);
    })
  );
};

async function addTokenHeader(
  request: HttpRequest<any>,
  authService: AuthService,
  sessionService: SessionService,
  token?: string | null
): Promise<HttpRequest<any>> {
  if (!token) {
    // Try auth token first (real authenticated user)
    const authToken = localStorage.getItem('aily_auth_token');
    if (authToken) {
      token = authToken;
    } else {
      // Fall back to anonymous session token
      token = sessionService.getToken();
    }
  }

  if (token) {
    return request.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`
      }
    });
  }

  return request;
}

function handle401Error(
  failedReq: HttpRequest<any>,
  next: HttpHandlerFn,
  authService: AuthService,
  sessionService: SessionService
): Observable<HttpEvent<any>> {
  // If already refreshing, share the same observable so concurrent 401s don't trigger multiple refreshes
  if (isRefreshing && refresh$) {
    return refresh$;
  }

  isRefreshing = true;

  refresh$ = from(authService.refreshAuthToken()).pipe(
    switchMap((refreshed) => {
      if (refreshed) {
        // Refresh succeeded: retry the original request with the new token
        return from(addTokenHeader(failedReq, authService, sessionService)).pipe(
          switchMap(retryReq => next(retryReq))
        );
      }

      // Refresh failed: check if we have a real auth token
      const authToken = localStorage.getItem('aily_auth_token');
      if (authToken) {
        // User was authenticated but token expired and refresh failed - logout
        return from(authService.logout()).pipe(
          switchMap(() => throwError(() => new Error('Token expired, please login again')))
        );
      }

      // No auth token - try creating a new anonymous session
      return from(sessionService.initialize()).pipe(
        switchMap(() => {
          const newToken = sessionService.getToken();
          if (newToken) {
            return from(addTokenHeader(failedReq, authService, sessionService, newToken)).pipe(
              switchMap(retryReq => next(retryReq))
            );
          }
          return throwError(() => new Error('Failed to establish session'));
        })
      );
    }),
    catchError((err) => {
      // Check if user was authenticated - if so, logout
      const authToken = localStorage.getItem('aily_auth_token');
      if (authToken) {
        return from(authService.logout()).pipe(
          switchMap(() => throwError(() => err))
        );
      }
      // For anonymous sessions, just propagate the error
      return throwError(() => err);
    }),
    shareReplay({ bufferSize: 1, refCount: false }),
    finalize(() => {
      setTimeout(() => {
        isRefreshing = false;
        refresh$ = null;
      }, 100);
    })
  );

  return refresh$;
}
