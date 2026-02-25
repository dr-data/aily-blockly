import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzGridModule } from 'ng-zorro-antd/grid';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { NzMessageService } from 'ng-zorro-antd/message';
import { TranslateModule } from '@ngx-translate/core';
import { ShareService, ExampleProject } from '../../services/share.service';

@Component({
  selector: 'app-example-gallery',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NzCardModule,
    NzGridModule,
    NzTagModule,
    NzButtonModule,
    NzSpinModule,
    NzEmptyModule,
    NzInputModule,
    NzSelectModule,
    NzTabsModule,
    NzIconModule,
    NzPageHeaderModule,
    TranslateModule
  ],
  templateUrl: './example-gallery.component.html',
  styleUrl: './example-gallery.component.scss'
})
export class ExampleGalleryComponent implements OnInit {
  private shareService = inject(ShareService);
  private router = inject(Router);
  private message = inject(NzMessageService);

  examples: ExampleProject[] = [];
  featuredExamples: ExampleProject[] = [];
  loading = true;
  cloning = false;

  searchText = '';
  selectedBoard = '';
  selectedDifficulty = '';

  boards = ['All', 'Arduino', 'ESP32', 'micro:bit', 'STM32'];
  difficulties = ['All', 'beginner', 'intermediate', 'advanced'];
  selectedBoardIndex = 0;

  ngOnInit(): void {
    this.loadFeatured();
    this.loadExamples();
  }

  loadFeatured(): void {
    this.shareService.getFeaturedExamples().subscribe({
      next: (examples) => {
        this.featuredExamples = examples;
      },
      error: () => {
        // Featured section is optional; silently ignore errors
      }
    });
  }

  loadExamples(): void {
    this.loading = true;
    const filters: any = {};
    if (this.selectedBoard) filters.board = this.selectedBoard;
    if (this.selectedDifficulty) filters.difficulty = this.selectedDifficulty;

    this.shareService.getExamples(filters).subscribe({
      next: (examples) => {
        this.examples = examples;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.message.error('Failed to load examples');
      }
    });
  }

  onBoardTabChange(index: number): void {
    this.selectedBoardIndex = index;
    this.selectedBoard = index === 0 ? '' : this.boards[index];
    this.loadExamples();
  }

  onDifficultyChange(value: string): void {
    this.selectedDifficulty = value === 'All' ? '' : value;
    this.loadExamples();
  }

  get filteredExamples(): ExampleProject[] {
    if (!this.searchText.trim()) {
      return this.examples;
    }
    const term = this.searchText.toLowerCase();
    return this.examples.filter(e =>
      e.name.toLowerCase().includes(term) ||
      e.description?.toLowerCase().includes(term)
    );
  }

  cloneExample(example: ExampleProject, event: Event): void {
    event.stopPropagation();
    if (this.cloning) return;

    this.cloning = true;
    this.shareService.cloneExample(example.slug).subscribe({
      next: (result) => {
        this.cloning = false;
        this.message.success(`Cloned "${example.name}" successfully`);
        if (result?.projectId) {
          this.router.navigate(['/project', result.projectId]);
        } else {
          this.router.navigate(['/dashboard']);
        }
      },
      error: () => {
        this.cloning = false;
        this.message.error('Failed to clone example');
      }
    });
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

  getDifficultyColor(difficulty: string | undefined): string {
    const colors: Record<string, string> = {
      'beginner': 'green',
      'intermediate': 'blue',
      'advanced': 'red',
    };
    return difficulty ? (colors[difficulty.toLowerCase()] || 'default') : 'default';
  }

  navigateBack(): void {
    this.router.navigate(['/dashboard']);
  }
}
