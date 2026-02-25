import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

/**
 * Handles OAuth callback in web mode.
 * Reads `code` and `state` from query params, exchanges for token, then navigates to main app.
 */
@Component({
  standalone: true,
  template: `<div style="display:flex;align-items:center;justify-content:center;height:100vh;color:#fff;">
    <p>{{ message }}</p>
  </div>`,
})
export class AuthCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private authService = inject(AuthService);

  message = 'Processing login...';

  async ngOnInit() {
    const code = this.route.snapshot.queryParamMap.get('code');
    const state = this.route.snapshot.queryParamMap.get('state');
    const error = this.route.snapshot.queryParamMap.get('error');
    const errorDescription = this.route.snapshot.queryParamMap.get('error_description');

    const result = await this.authService.handleOAuthCallback({
      code: code ?? undefined,
      state: state ?? undefined,
      error: error ?? undefined,
      error_description: errorDescription ?? undefined,
    });

    if (result.success) {
      this.message = 'Login successful! Redirecting...';
      this.router.navigate(['/main/guide']);
    } else {
      this.message = result.message || 'Login failed. Redirecting...';
      setTimeout(() => this.router.navigate(['/main/guide']), 2000);
    }
  }
}
