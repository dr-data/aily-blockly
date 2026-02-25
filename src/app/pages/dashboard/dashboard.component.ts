import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { NzGridModule } from 'ng-zorro-antd/grid';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { CloudProjectService, CloudProject } from '../../services/cloud-project.service';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    NzCardModule,
    NzButtonModule,
    NzEmptyModule,
    NzSpinModule,
    NzTagModule,
    NzDropDownModule,
    NzIconModule,
    NzModalModule,
    NzPageHeaderModule,
    NzGridModule,
    NzToolTipModule,
    TranslateModule
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent implements OnInit {
  private cloudProjectService = inject(CloudProjectService);
  private router = inject(Router);
  private modal = inject(NzModalService);
  private message = inject(NzMessageService);

  projects: CloudProject[] = [];
  loading = true;

  ngOnInit(): void {
    this.loadProjects();
  }

  loadProjects(): void {
    this.loading = true;
    this.cloudProjectService.listProjects().subscribe({
      next: (projects) => {
        this.projects = projects;
        this.loading = false;
      },
      error: (err) => {
        console.error('Failed to load projects:', err);
        this.loading = false;
      }
    });
  }

  createNewProject(): void {
    this.router.navigate(['/new']);
  }

  openProject(project: CloudProject): void {
    const editorType = project.devMode === 'code' ? 'code' : 'blockly';
    this.router.navigate(['/project', project.id, editorType]);
  }

  deleteProject(project: CloudProject, event: Event): void {
    event.stopPropagation();
    this.modal.confirm({
      nzTitle: 'Delete Project',
      nzContent: `Are you sure you want to delete "${project.name}"? This action cannot be undone.`,
      nzOkText: 'Delete',
      nzOkDanger: true,
      nzOnOk: () => {
        this.cloudProjectService.deleteProject(project.id).subscribe({
          next: () => {
            this.message.success('Project deleted');
            this.projects = this.projects.filter(p => p.id !== project.id);
          },
          error: () => {
            this.message.error('Failed to delete project');
          }
        });
      }
    });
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

  getBoardColor(boardName: string): string {
    const colors: Record<string, string> = {
      'arduino': 'cyan',
      'esp32': 'orange',
      'microbit': 'purple',
      'stm32': 'blue',
      'nrf5': 'green',
      'raspberry': 'magenta',
    };
    const key = Object.keys(colors).find(k => boardName?.toLowerCase().includes(k));
    return key ? colors[key] : 'default';
  }

  getDevModeLabel(devMode: string | undefined): string {
    if (devMode === 'code') return 'Code';
    return 'Blockly';
  }

  getDevModeIcon(devMode: string | undefined): string {
    if (devMode === 'code') return 'code';
    return 'build';
  }
}
