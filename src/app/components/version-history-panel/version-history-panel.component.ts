import { Component, Input, OnInit, OnChanges, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzTimelineModule } from 'ng-zorro-antd/timeline';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { VersionHistoryService, ProjectVersion } from '../../services/version-history.service';

@Component({
  selector: 'app-version-history-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NzTimelineModule,
    NzButtonModule,
    NzModalModule,
    NzSpinModule,
    NzTagModule,
    NzEmptyModule,
    NzInputModule,
    NzToolTipModule,
  ],
  template: `
    <div class="version-history-panel">
      <div class="panel-header">
        <span class="panel-title">Version History</span>
        <div class="panel-actions">
          <input
            nz-input
            placeholder="Snapshot label (optional)"
            [(ngModel)]="newLabel"
            class="label-input"
            (keydown.enter)="createSnapshot()"
          />
          <button
            nz-button
            nzType="primary"
            nzSize="small"
            [nzLoading]="creating"
            (click)="createSnapshot()"
            [disabled]="!projectId"
          >
            <i class="fa-light fa-camera"></i>
            Save Snapshot
          </button>
        </div>
      </div>

      <nz-spin [nzSpinning]="loading" class="panel-content">
        <nz-empty
          *ngIf="!loading && versions.length === 0"
          nzNotFoundContent="No version history yet"
        ></nz-empty>

        <nz-timeline *ngIf="versions.length > 0">
          <nz-timeline-item
            *ngFor="let v of versions"
            [nzColor]="getTriggerColor(v.trigger)"
          >
            <div class="version-item">
              <div class="version-header">
                <span class="version-number">#{{ v.version }}</span>
                <nz-tag [nzColor]="getTriggerColor(v.trigger)">
                  {{ getTriggerLabel(v.trigger) }}
                </nz-tag>
                <span class="version-size">{{ formatSize(v.size) }}</span>
              </div>
              <div class="version-label" *ngIf="v.label">{{ v.label }}</div>
              <div class="version-time">{{ formatTime(v.createdAt) }}</div>
              <div class="version-actions">
                <button
                  nz-button
                  nzType="default"
                  nzSize="small"
                  nz-tooltip
                  nzTooltipTitle="Restore project to this version"
                  [nzLoading]="restoringId === v.id"
                  (click)="confirmRestore(v)"
                >
                  <i class="fa-light fa-clock-rotate-left"></i>
                  Restore
                </button>
                <button
                  nz-button
                  nzType="default"
                  nzSize="small"
                  nzDanger
                  nz-tooltip
                  nzTooltipTitle="Delete this version"
                  [nzLoading]="deletingId === v.id"
                  (click)="confirmDelete(v)"
                >
                  <i class="fa-light fa-trash"></i>
                </button>
              </div>
            </div>
          </nz-timeline-item>
        </nz-timeline>

        <div class="load-more" *ngIf="hasMore && !loading">
          <button nz-button nzType="link" nzSize="small" (click)="loadMore()">
            Load more...
          </button>
        </div>
      </nz-spin>
    </div>
  `,
  styles: [`
    .version-history-panel {
      display: flex;
      flex-direction: column;
      height: 100%;
      padding: 12px;
      overflow: hidden;
    }

    .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
      flex-shrink: 0;
    }

    .panel-title {
      font-size: 14px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.85);
    }

    .panel-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .label-input {
      width: 160px;
      font-size: 12px;
    }

    .panel-content {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
    }

    .version-item {
      padding-bottom: 4px;
    }

    .version-header {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 2px;
    }

    .version-number {
      font-weight: 600;
      font-size: 13px;
      color: rgba(255, 255, 255, 0.85);
    }

    .version-size {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.35);
      margin-left: auto;
    }

    .version-label {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.65);
      margin-bottom: 2px;
    }

    .version-time {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.35);
      margin-bottom: 6px;
    }

    .version-actions {
      display: flex;
      gap: 6px;
    }

    .version-actions button {
      font-size: 12px;
    }

    .load-more {
      text-align: center;
      padding: 8px 0;
    }
  `],
})
export class VersionHistoryPanelComponent implements OnInit, OnChanges {
  @Input() projectId: string = '';

  private versionService = inject(VersionHistoryService);
  private modal = inject(NzModalService);
  private message = inject(NzMessageService);

  versions: ProjectVersion[] = [];
  loading = false;
  creating = false;
  restoringId: string | null = null;
  deletingId: string | null = null;
  newLabel = '';
  total = 0;

  get hasMore(): boolean {
    return this.versions.length < this.total;
  }

  ngOnInit(): void {
    if (this.projectId) {
      this.loadVersions();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] && !changes['projectId'].firstChange) {
      this.versions = [];
      this.total = 0;
      if (this.projectId) {
        this.loadVersions();
      }
    }
  }

  loadVersions(): void {
    this.loading = true;
    this.versionService.listVersions(this.projectId).subscribe({
      next: (res) => {
        this.versions = res.versions;
        this.total = res.total;
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.message.error('Failed to load version history');
      },
    });
  }

  loadMore(): void {
    const offset = this.versions.length;
    this.versionService.listVersions(this.projectId, offset).subscribe({
      next: (res) => {
        this.versions = [...this.versions, ...res.versions];
        this.total = res.total;
      },
      error: () => {
        this.message.error('Failed to load more versions');
      },
    });
  }

  createSnapshot(): void {
    if (!this.projectId || this.creating) return;

    this.creating = true;
    const label = this.newLabel.trim() || undefined;

    this.versionService.createVersion(this.projectId, label).subscribe({
      next: (version) => {
        this.creating = false;
        this.newLabel = '';
        this.message.success('Snapshot created');
        this.loadVersions();
      },
      error: () => {
        this.creating = false;
        this.message.error('Failed to create snapshot');
      },
    });
  }

  confirmRestore(version: ProjectVersion): void {
    this.modal.confirm({
      nzTitle: 'Restore Version',
      nzContent: `Are you sure you want to restore to version #${version.version}${version.label ? ' (' + version.label + ')' : ''}? This will replace all current project files.`,
      nzOkText: 'Restore',
      nzOkDanger: true,
      nzOnOk: () => this.restoreVersion(version),
    });
  }

  private restoreVersion(version: ProjectVersion): void {
    this.restoringId = version.id;
    this.versionService.restoreVersion(this.projectId, version.id).subscribe({
      next: (result) => {
        this.restoringId = null;
        this.message.success(`Restored to version #${version.version} (${result.fileCount} files)`);
      },
      error: () => {
        this.restoringId = null;
        this.message.error('Failed to restore version');
      },
    });
  }

  confirmDelete(version: ProjectVersion): void {
    this.modal.confirm({
      nzTitle: 'Delete Version',
      nzContent: `Are you sure you want to delete version #${version.version}${version.label ? ' (' + version.label + ')' : ''}? This cannot be undone.`,
      nzOkText: 'Delete',
      nzOkDanger: true,
      nzOnOk: () => this.deleteVersion(version),
    });
  }

  private deleteVersion(version: ProjectVersion): void {
    this.deletingId = version.id;
    this.versionService.deleteVersion(this.projectId, version.id).subscribe({
      next: () => {
        this.deletingId = null;
        this.versions = this.versions.filter((v) => v.id !== version.id);
        this.total--;
        this.message.success('Version deleted');
      },
      error: () => {
        this.deletingId = null;
        this.message.error('Failed to delete version');
      },
    });
  }

  getTriggerColor(trigger: string): string {
    switch (trigger) {
      case 'MANUAL':
        return 'blue';
      case 'AUTO_SAVE':
        return 'green';
      case 'PRE_COMPILE':
        return 'orange';
      default:
        return 'gray';
    }
  }

  getTriggerLabel(trigger: string): string {
    switch (trigger) {
      case 'MANUAL':
        return 'Manual';
      case 'AUTO_SAVE':
        return 'Auto';
      case 'PRE_COMPILE':
        return 'Pre-compile';
      default:
        return trigger;
    }
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  formatTime(isoString: string): string {
    const date = new Date(isoString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 60) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;

    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  }
}
