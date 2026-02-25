import { Injectable } from '@angular/core';
import { BlocklyService } from './blockly.service';
import { ActionService } from '../../../services/action.service';
import { HistoryService } from './history.service';
import { arduinoGenerator } from '../components/blockly/generators/arduino/arduino';
import { CloudProjectService } from '../../../services/cloud-project.service';


@Injectable({
  providedIn: 'root'
})
export class _ProjectService {

  currentProjectPath;
  currentPackageData;
  /** Cloud project ID for web SaaS mode. */
  cloudProjectId: string | null = null;
  private initialized = false; // 防止重复初始化

  /** True when running in the web SaaS mode. */
  get isCloudMode(): boolean {
    return true;
  }

  constructor(
    private blocklyService: BlocklyService,
    private actionService: ActionService,
    private historyService: HistoryService,
    private cloudProjectService: CloudProjectService
  ) { }

  init() {
    if (this.initialized) {
      console.warn('_ProjectService 已经初始化过了，跳过重复初始化');
      return;
    }
    
    this.initialized = true;

    this.actionService.listen('project-save', async (action) => {
      await this.save(action.payload.path);
    }, 'project-save-handler');
    this.actionService.listen('project-check-unsaved', (action) => {
      let result = this.hasUnsavedChanges();
      return { hasUnsavedChanges: result };
    }, 'project-check-unsaved-handler');
  }

  // 初始化历史服务（在设置 currentProjectPath 后调用）
  initHistory() {
    if (this.currentProjectPath) {
      this.historyService.init(this.currentProjectPath, this.blocklyService);
    }
  }

  destroy() {
    this.actionService.unlisten('project-save-handler');
    this.actionService.unlisten('project-check-unsaved-handler');
    this.historyService.destroy();
    this.initialized = false; // 重置初始化状态
  }

  close() {

  }

  hasUnsavedChanges(): boolean {
    // In web/cloud mode, we cannot cheaply diff against server state;
    // rely on the workspace change listener instead.
    return false;
  }

  async save(path: string, createHistory: boolean = true) {
    const jsonData = this.blocklyService.getWorkspaceJson();

    if (this.isCloudMode && this.cloudProjectId) {
      // Cloud mode: save via HTTP API
      try {
        await this.cloudProjectService.writeFile(
          this.cloudProjectId,
          'project.abi',
          JSON.stringify(jsonData, null, 2)
        ).toPromise();
        console.log('Cloud save project.abi success');
      } catch (error) {
        console.error('Cloud save project.abi failed:', error);
      }
      return;
    }

    // Local filesystem save is not available in web mode
  }

  restoreVersion(versionId: string) {
    this.historyService.restoreVersion(versionId, (path: string) => {
      // 保存到文件 (覆盖当前项目文件)
      this.save(path, false);
    });
  }
}
