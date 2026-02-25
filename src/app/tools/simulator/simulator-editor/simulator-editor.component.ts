import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subject, takeUntil } from 'rxjs';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { SimulatorService, SimulatorState } from './simulator.service';
import { ProjectService } from '../../../services/project.service';

@Component({
  selector: 'app-simulator-editor',
  imports: [
    CommonModule,
    NzEmptyModule,
    NzSpinModule,
    NzAlertModule,
    NzButtonModule,
    NzIconModule,
  ],
  templateUrl: './simulator-editor.component.html',
  styleUrl: './simulator-editor.component.scss',
})
export class SimulatorEditorComponent implements OnInit, OnDestroy {
  @ViewChild('simulatorFrame', { static: false })
  iframeRef!: ElementRef<HTMLIFrameElement>;

  /** Sanitised URL bound to the iframe [src]. */
  safeUrl: SafeResourceUrl | null = null;

  /** Raw embed URL string (used for *ngIf gating). */
  embedUrl: string | null = null;

  /** Current simulator lifecycle state. */
  state: SimulatorState = 'idle';

  /** Current board name derived from the active project. */
  boardName = '';

  /** Whether the board is supported by any simulator. */
  isSupported = false;

  /** Simulator type label for display purposes. */
  simulatorTypeLabel = '';

  private destroy$ = new Subject<void>();

  constructor(
    private sanitizer: DomSanitizer,
    private simulatorService: SimulatorService,
    private projectService: ProjectService,
  ) {}

  ngOnInit(): void {
    // React to state changes from the service.
    this.simulatorService.state$
      .pipe(takeUntil(this.destroy$))
      .subscribe((s) => (this.state = s));

    // Resolve board from the current project.
    this.resolveBoardAndLoad();

    // Re-resolve when the board changes.
    this.projectService.boardChangeSubject
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.resolveBoardAndLoad());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.simulatorService.reset();
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  /** Reload the simulator iframe with the current board. */
  reload(): void {
    this.resolveBoardAndLoad();
  }

  /** Called when the iframe finishes loading. */
  onIframeLoad(): void {
    this.simulatorService.markLoaded();
  }

  /** Called when the iframe fails to load. */
  onIframeError(): void {
    this.simulatorService.markError('Failed to load simulator');
  }

  // ---------------------------------------------------------------------------
  // Internal
  // ---------------------------------------------------------------------------

  private resolveBoardAndLoad(): void {
    const board = this.projectService.currentPackageData?.board ?? '';
    this.boardName = board;
    this.isSupported = this.simulatorService.isSupported(board);

    const simType = this.simulatorService.getSimulatorType(board);
    this.simulatorTypeLabel = this.getTypeLabel(simType);

    const url = this.simulatorService.getEmbedUrl(board);
    this.embedUrl = url;
    this.safeUrl = url
      ? this.sanitizer.bypassSecurityTrustResourceUrl(url)
      : null;
  }

  private getTypeLabel(type: 'wokwi' | 'makecode' | 'none'): string {
    switch (type) {
      case 'wokwi':
        return 'Wokwi';
      case 'makecode':
        return 'MakeCode';
      default:
        return '';
    }
  }
}
