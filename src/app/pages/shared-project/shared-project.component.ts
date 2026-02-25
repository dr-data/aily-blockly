import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzStatisticModule } from 'ng-zorro-antd/statistic';
import { NzDescriptionsModule } from 'ng-zorro-antd/descriptions';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzResultModule } from 'ng-zorro-antd/result';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzListModule } from 'ng-zorro-antd/list';
import { NzMessageService } from 'ng-zorro-antd/message';
import { TranslateModule } from '@ngx-translate/core';
import { ShareService, SharedProject } from '../../services/share.service';

@Component({
  selector: 'app-shared-project',
  standalone: true,
  imports: [
    CommonModule,
    NzCardModule,
    NzButtonModule,
    NzStatisticModule,
    NzDescriptionsModule,
    NzTagModule,
    NzSpinModule,
    NzResultModule,
    NzIconModule,
    NzToolTipModule,
    NzDividerModule,
    NzListModule,
    TranslateModule
  ],
  templateUrl: './shared-project.component.html',
  styleUrl: './shared-project.component.scss'
})
export class SharedProjectComponent implements OnInit {
  private shareService = inject(ShareService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private message = inject(NzMessageService);

  project: SharedProject | null = null;
  loading = true;
  notFound = false;
  forking = false;
  shareId = '';
  selectedFileIndex = 0;

  ngOnInit(): void {
    this.shareId = this.route.snapshot.paramMap.get('shareId') || '';
    if (this.shareId) {
      this.loadProject();
    } else {
      this.notFound = true;
      this.loading = false;
    }
  }

  loadProject(): void {
    this.loading = true;
    this.shareService.getSharedProject(this.shareId).subscribe({
      next: (project) => {
        this.project = project;
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        if (err.status === 404) {
          this.notFound = true;
        } else {
          this.message.error('Failed to load shared project');
        }
      }
    });
  }

  forkProject(): void {
    if (!this.project || this.forking) return;

    this.forking = true;
    this.shareService.forkProject(this.project.id).subscribe({
      next: (result) => {
        this.forking = false;
        this.message.success('Project forked successfully');
        if (result?.projectId) {
          this.router.navigate(['/project', result.projectId]);
        } else {
          this.router.navigate(['/dashboard']);
        }
      },
      error: () => {
        this.forking = false;
        this.message.error('Failed to fork project. Please sign in first.');
      }
    });
  }

  get shareUrl(): string {
    return this.shareService.createShareLink(this.shareId);
  }

  copyShareUrl(): void {
    navigator.clipboard.writeText(this.shareUrl).then(() => {
      this.message.success('Share URL copied to clipboard');
    }).catch(() => {
      this.message.error('Failed to copy URL');
    });
  }

  selectFile(index: number): void {
    this.selectedFileIndex = index;
  }

  get selectedFile(): any | null {
    if (!this.project?.files?.length) return null;
    return this.project.files[this.selectedFileIndex] || null;
  }

  getBoardColor(boardName: string): string {
    const colors: Record<string, string> = {
      'arduino': 'cyan',
      'esp32': 'orange',
      'microbit': 'purple',
      'micro:bit': 'purple',
      'stm32': 'blue',
      'nrf5': 'green',
      'raspberry': 'magenta',
    };
    const key = Object.keys(colors).find(k => boardName?.toLowerCase().includes(k));
    return key ? colors[key] : 'default';
  }

  getRelativeTime(dateStr: string): string {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 30) return `${days}d ago`;
    return date.toLocaleDateString();
  }

  navigateToDashboard(): void {
    this.router.navigate(['/dashboard']);
  }
}
