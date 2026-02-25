import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzAlertModule } from 'ng-zorro-antd/alert';

@Component({
  selector: 'app-browser-compat-banner',
  standalone: true,
  imports: [CommonModule, NzAlertModule],
  template: `
    <nz-alert
      *ngIf="!isSerialSupported"
      nzType="warning"
      nzBanner
      [nzMessage]="bannerMessage"
      nzCloseable
    ></nz-alert>
    <ng-template #bannerMessage>
      Serial port features require Chrome, Edge, or Opera.
      <a href="https://caniuse.com/web-serial" target="_blank" rel="noopener">Learn more</a>
    </ng-template>
  `,
  styles: [`
    :host {
      display: block;
    }
    a {
      color: #1890ff;
      text-decoration: underline;
    }
  `]
})
export class BrowserCompatBannerComponent {
  isSerialSupported = 'serial' in navigator;
}
