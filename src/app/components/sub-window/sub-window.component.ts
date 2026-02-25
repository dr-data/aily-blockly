import { Component, Input, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { PlatformService } from '../../services/platform.service';

@Component({
  selector: 'app-sub-window',
  imports: [],
  templateUrl: './sub-window.component.html',
  styleUrl: './sub-window.component.scss',
})
export class SubWindowComponent implements OnDestroy {
  @Input() title = 'sub-window';
  @Input() winBtns = ['gomain', 'minimize', 'maximize', 'close'];

  currentUrl;
  isMacFullScreen = false;
  private fullscreenHandler?: () => void;

  get isMac() {
    return this.platformService.isMac();
  }

  get isWindowFullScreen() {
    return !!document.fullscreenElement;
  }

  constructor(
    private router: Router,
    private platformService: PlatformService,
    private cd: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.currentUrl = this.router.url;
  }

  ngAfterViewInit() {
    // Listen for fullscreen changes via browser API
    this.fullscreenHandler = () => {
      this.isMacFullScreen = !!document.fullscreenElement;
      setTimeout(() => {
        this.cd.detectChanges();
      }, 0);
    };
    document.addEventListener('fullscreenchange', this.fullscreenHandler);
  }

  ngOnDestroy() {
    if (this.fullscreenHandler) {
      document.removeEventListener('fullscreenchange', this.fullscreenHandler);
    }
  }

  goMain() {
    if (window['iWindow']) window['iWindow'].goMain(this.currentUrl);
  }

  minimize() {
    if (window['iWindow']) window['iWindow'].minimize();
  }

  maximize() {
    if (!window['iWindow']) return;
    if (window['iWindow'].isMaximized()) {
      window['iWindow'].unmaximize();
    } else {
      window['iWindow'].maximize();
    }
    // 状态会通过事件监听器自动更新
  }

  close() {
    if (window['iWindow']) window['iWindow'].close();
  }
}
