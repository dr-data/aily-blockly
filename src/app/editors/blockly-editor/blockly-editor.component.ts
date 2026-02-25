import { ChangeDetectorRef, Component } from '@angular/core';
import { LibManagerComponent } from './components/lib-manager/lib-manager.component';
import { NotificationComponent } from '../../components/notification/notification.component';
import { UiService } from '../../services/ui.service';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ConfigService } from '../../services/config.service';
import { BlocklyService } from './services/blockly.service';
import { BlocklyComponent } from './components/blockly/blockly.component';
import { _ProjectService } from './services/project.service';
import { _UploaderService } from './services/uploader.service';
import { _BuilderService } from './services/builder.service';
import { BitmapUploadService } from './services/bitmap-upload.service';
import { ProjectService } from '../../services/project.service';
import { DevToolComponent } from './components/dev-tool/dev-tool.component';
import { HistoryService } from './services/history.service';
import { OnboardingService } from '../../services/onboarding.service';
import { BLOCKLY_ONBOARDING_CONFIG } from '../../configs/onboarding.config';
import { NoticeService } from '../../services/notice.service';
import { CloudProjectService } from '../../services/cloud-project.service';

@Component({
  selector: 'app-blockly-editor',
  imports: [
    BlocklyComponent,
    LibManagerComponent,
    NotificationComponent,
    TranslateModule,
    DevToolComponent
  ],
  providers: [
    _BuilderService,
    _UploaderService,
    BitmapUploadService
  ],
  templateUrl: './blockly-editor.component.html',
  styleUrl: './blockly-editor.component.scss'
})
export class BlocklyEditorComponent {
  showLibraryManager = false;

  devmode;

  get developerMode() {
    return this.configService.data.devmode;
  }

  /** True when running in the web SaaS mode. */
  get isCloudMode(): boolean {
    return true;
  }

  /** Cloud project ID extracted from route params (web mode only). */
  private cloudProjectId: string | null = null;

  constructor(
    private cd: ChangeDetectorRef,
    private uiService: UiService,
    private activatedRoute: ActivatedRoute,
    private blocklyService: BlocklyService,
    private message: NzMessageService,
    private configService: ConfigService,
    private projectService: ProjectService,
    private _projectService: _ProjectService,
    private _builderService: _BuilderService,
    private _uploadService: _UploaderService,
    private onboardingService: OnboardingService,
    private translate: TranslateService,
    private noticeService: NoticeService,
    private cloudProjectService: CloudProjectService
  ) { }

  ngOnInit(): void {
    if (this.isCloudMode) {
      // Web SaaS mode: get projectId from parent route /project/:projectId/blockly
      this.activatedRoute.parent?.params.subscribe(params => {
        const projectId = params['projectId'];
        if (projectId) {
          this.cloudProjectId = projectId;
          console.log('Cloud project ID', projectId);
          this.loadCloudProject(projectId).catch(error => {
            console.error('加载云端项目失败', error);
            this.message.error('加载项目失败，请检查网络连接');
          });
        } else {
          this.message.error('没有找到项目ID');
        }
      });
    }

    this._projectService.init();
    this._builderService.init();
    this._uploadService.init();

    // 阻止鼠标按键前进后退
    window.history.replaceState(null, '', window.location.href);
    window.history.pushState(null, '', window.location.href);
  }

  ngOnDestroy(): void {
    this._projectService.destroy();
    this._builderService.cancel();
    this._builderService.destroy();
    this._uploadService.cancel();
    this._uploadService.destroy();
    document.title = 'aily blockly';
    this.blocklyService.reset();
    if (this.isCloudMode) {
      this.cloudProjectService.closeProject();
    }
  }

  // loadProject is not used in web mode; project loading happens via loadCloudProject

  /**
   * Load a project from the cloud backend (web SaaS mode).
   * Fetches project metadata and the Blockly workspace JSON (project.abi)
   * via CloudProjectService HTTP calls.
   */
  async loadCloudProject(projectId: string) {
    // 1. Load project metadata
    const project = await this.cloudProjectService.openProject(projectId);
    const packageJson: any = {
      name: project.name,
      nickname: project.nickname || project.name,
      devmode: project.devMode || 'arduino',
      board: project.boardName,
    };

    this.devmode = packageJson.devmode;
    document.title = `aily blockly - ${packageJson.nickname}`;

    this._projectService.currentPackageData = packageJson;
    this._projectService.cloudProjectId = projectId;
    this.projectService.currentPackageData = packageJson;
    window['packageJson'] = packageJson;
    window['projectService'] = this.projectService;

    // 2. Load board config from cloud if available
    this.uiService.updateFooterState({ state: 'doing', text: this.translate.instant('BLOCKLY_EDITOR.LOADING_BOARD_CONFIG') });
    try {
      const boardJsonStr = await this.cloudProjectService.readFile(projectId, 'board.json').toPromise();
      if (boardJsonStr) {
        const boardJson = JSON.parse(boardJsonStr);
        this.projectService.currentBoardConfig = boardJson;
        this.blocklyService.boardConfig = boardJson;
        window['boardConfig'] = boardJson;
      }
    } catch (e) {
      console.warn('Cloud board.json not found, using defaults', e);
    }

    // 3. Load blockly libraries from cloud project metadata
    this.uiService.updateFooterState({ state: 'doing', text: this.translate.instant('BLOCKLY_EDITOR.LOADING_BLOCKLY_LIB') });
    // In cloud mode, libraries are managed server-side; skip npm-based loading

    // 4. Load project.abi (Blockly workspace JSON)
    this.uiService.updateFooterState({ state: 'doing', text: this.translate.instant('BLOCKLY_EDITOR.LOADING_BLOCKLY_PROGRAM') });
    try {
      const abiStr = await this.cloudProjectService.readFile(projectId, 'project.abi').toPromise();
      if (abiStr) {
        const jsonData = JSON.parse(abiStr);
        this.blocklyService.loadAbiJson(jsonData);
      }
    } catch (e) {
      console.warn('Cloud project.abi not found, starting with empty workspace', e);
    }

    // 5. Done
    this.uiService.updateFooterState({ state: 'done', text: this.translate.instant('BLOCKLY_EDITOR.PROJECT_LOAD_SUCCESS') });
    this.projectService.stateSubject.next('loaded');

    // Check onboarding
    this.checkBlocklyOnboarding();
  }

  openProjectManager() {
    if (this.blocklyService.checkAiWaiting()) {
      return;
    }
    // this.uiService.closeToolAll();
    this.showLibraryManager = !this.showLibraryManager;
    this.cd.detectChanges();
  }

  // 检查是否需要显示新手引导
  private checkBlocklyOnboarding() {
    const hasSeenOnboarding = this.configService.data.blocklyOnboardingCompleted;
    if (!hasSeenOnboarding) {
      // 延迟显示引导，确保 Blockly 工作区已完全渲染
      setTimeout(() => {
        this.onboardingService.start(BLOCKLY_ONBOARDING_CONFIG, {
          onClosed: () => this.onOnboardingClosed(),
          onCompleted: () => this.onOnboardingClosed()
        });
      }, 500);
    }
  }

  // 引导关闭或完成时的处理
  private onOnboardingClosed() {
    this.configService.data.blocklyOnboardingCompleted = true;
    this.configService.save();
  }

  // 测试用
  reload() {
    this.projectService.projectOpen();
  }
}
