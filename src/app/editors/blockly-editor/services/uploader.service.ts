import { Injectable, inject } from "@angular/core";
import { ProjectService } from "../../../services/project.service";
import { NzMessageService } from "ng-zorro-antd/message";
import { _BuilderService } from "./builder.service";
import { NoticeService } from "../../../services/notice.service";
import { LogService } from "../../../services/log.service";
import { ActionState } from "../../../services/ui.service";
import { ActionService } from "../../../services/action.service";
import { arduinoGenerator } from "../components/blockly/generators/arduino/arduino";
import { BlocklyService } from "./blockly.service";
import { WorkflowService, ProcessState } from '../../../services/workflow.service';
import { WebFlasherService, FlashProgress } from '../../../services/web-flasher.service';
import { Subscription } from 'rxjs';

@Injectable()
export class _UploaderService {

  private webFlasher = inject(WebFlasherService);
  private webFlashProgressSub: Subscription | null = null;

  constructor(
    private projectService: ProjectService,
    private message: NzMessageService,
    private _builderService: _BuilderService,
    private noticeService: NoticeService,
    private logService: LogService,
    private actionService: ActionService,
    private blocklyService: BlocklyService,
    private workflowService: WorkflowService,
  ) { }

  uploadInProgress = false;
  private streamId: string | null = null;
  private uploadCompleted = false;
  private isErrored = false;
  private processExitCode: number | null = null; // 记录进程退出码
  cancelled = false;
  private uploadPromiseReject: any = null; // 保存 Promise 的 reject 函数

  private initialized = false; // 防止重复初始化

  init() {
    if (this.initialized) {
      console.warn('_UploaderService 已经初始化过了，跳过重复初始化');
      return;
    }

    this.initialized = true;
    this.actionService.listen('upload-begin', async (action) => {
      try {
        const result = await this.upload();
        return { success: true, result };
      } catch (msg) {
        return { success: false, result: msg };
      }
    }, 'uploader-upload-begin');
    this.actionService.listen('upload-cancel', (action) => {
      this.cancel();
    }, 'uploader-upload-cancel');
    
    // 监听 softdevice 烧录请求
    this.actionService.listen('flash-softdevice', async (action) => {
      try {
        const { softdeviceName, serialPort } = action.payload;
        const result = await this.flashSoftdevice(softdeviceName, serialPort);
        return { success: result.success, result };
      } catch (error: any) {
        return { success: false, result: { success: false, message: error.message || '烧录失败' } };
      }
    }, 'uploader-flash-softdevice');
  }

  destroy() {
    console.log("_UploaderService destroy");
    this.actionService.unlisten('uploader-upload-begin');
    this.actionService.unlisten('uploader-upload-cancel');
    this.actionService.unlisten('uploader-flash-softdevice');
    this.cleanupWebFlashSub();
    this.initialized = false; // 重置初始化状态
  }

  /**
   * 安全的通知更新方法
   * 在取消状态下阻止所有非取消相关的UI更新
   */
  private safeUpdateNotice(config: any) {
    // 如果已取消，只允许更新为取消状态
    if (this.cancelled) {
      if (config.state === 'warn' && config.title && config.title.includes('取消')) {
        this.noticeService.update(config);
      }
      // 其他所有更新都被忽略
      return;
    }
    
    // 正常状态下直接更新
    this.noticeService.update(config);
  }

  // 添加这个错误处理方法
  private handleUploadError(errorMessage: string, title = "上传失败") {
    // console.error("handle errror: ", errorMessage);
    this.noticeService.update({
      title: title,
      text: errorMessage,
      detail: errorMessage,
      state: 'error',
      setTimeout: 600000
    });

    this.isErrored = true;
    this._builderService.isUploading = false;
  }

  async upload(): Promise<ActionState> {
    // Web mode: use WebFlasherService for browser-based flashing
    return this.uploadWeb();
  }

  /**
   * Web mode upload: compile on server, then flash via WebFlasherService.
   * Uses the compile API to get a binary URL, then uses esptool-js or file download.
   */
  private async uploadWeb(): Promise<ActionState> {
    this.isErrored = false;
    this.cancelled = false;
    this.uploadCompleted = false;
    this.uploadInProgress = true;

    try {
      // Check if currently building
      if (this.workflowService.currentState === ProcessState.BUILDING) {
        this.message.warning('Compilation in progress, please wait');
        this.uploadInProgress = false;
        return Promise.reject({ state: 'warn', text: 'Compilation in progress' });
      }

      // Step 1: Compile if needed
      const code = arduinoGenerator.workspaceToCode(this.blocklyService.workspace);
      const needsBuild = !this._builderService.passed ||
                        code !== this._builderService.lastCode;

      if (needsBuild) {
        try {
          await this._builderService.build();
        } catch (error) {
          this.uploadInProgress = false;
          if (this._builderService.cancelled || this.cancelled) {
            return Promise.reject({ state: 'warn', text: 'Compilation cancelled' });
          }
          return Promise.reject({ state: 'error', text: 'Compilation failed' });
        }

        if (!this._builderService.passed) {
          this.uploadInProgress = false;
          return Promise.reject({ state: 'error', text: 'Compilation failed' });
        }
      }

      if (this.cancelled) {
        this.uploadInProgress = false;
        return Promise.reject({ state: 'warn', text: 'Upload cancelled' });
      }

      // Step 2: Enter upload state
      if (!this.workflowService.startUpload()) {
        this.uploadInProgress = false;
        this.message.warning('System busy, please try again later');
        return Promise.reject({ state: 'warn', text: 'System busy' });
      }

      this._builderService.isUploading = true;

      // Step 3: Get board info and binary URL
      const boardJson = await this.projectService.getBoardJson();
      const boardName = boardJson?.name || 'unknown';

      // The builder service should have a compiled binary URL after web compilation
      const binaryUrl = this._builderService['compiledBinaryUrl'] ||
                        this._builderService['lastBinaryUrl'];

      if (!binaryUrl) {
        this._builderService.isUploading = false;
        this.uploadInProgress = false;
        this.workflowService.finishUpload(false, 'No compiled binary available');

        // Fall back: offer download if possible
        this.noticeService.update({
          title: 'Upload',
          text: 'No binary URL available. Please compile first.',
          state: 'error',
          setTimeout: 10000
        });
        return Promise.reject({ state: 'error', text: 'No compiled binary available' });
      }

      // Step 4: Show progress notification
      this.noticeService.update({
        title: 'Uploading',
        text: `Flashing ${boardName}...`,
        state: 'doing',
        progress: 0,
        setTimeout: 0,
        stop: () => { this.cancel(); }
      });

      // Subscribe to WebFlasher progress
      this.webFlashProgressSub = this.webFlasher.progress$.subscribe((p: FlashProgress) => {
        if (this.cancelled) return;

        if (p.stage === 'error') {
          this.noticeService.update({
            title: 'Upload Failed',
            text: p.message,
            state: 'error',
            setTimeout: 60000
          });
        } else if (p.stage === 'done') {
          // Handled in the completion logic below
        } else {
          this.noticeService.update({
            title: 'Uploading',
            text: p.message,
            state: 'doing',
            progress: p.progress,
            setTimeout: 0,
            stop: () => { this.cancel(); }
          });
        }
      });

      // Step 5: Flash using WebFlasherService
      const boardType = WebFlasherService.detectBoardType(boardName);

      const success = await this.webFlasher.flash({
        boardType,
        boardName,
        binaryUrl,
        chip: boardJson?.chip || undefined,
        baudRate: boardJson?.baudRate || undefined,
      });

      // Step 6: Handle result
      this.cleanupWebFlashSub();
      this._builderService.isUploading = false;
      this.uploadInProgress = false;

      if (this.cancelled) {
        this.workflowService.finishUpload(false, 'Cancelled');
        return Promise.reject({ state: 'warn', text: 'Upload cancelled' });
      }

      if (success) {
        this.noticeService.update({
          title: 'Upload Complete',
          text: 'Firmware uploaded successfully',
          state: 'done',
          setTimeout: 5000
        });
        this.workflowService.finishUpload(true);
        return { state: 'done', text: 'Upload complete' };
      } else {
        this.noticeService.update({
          title: 'Upload Failed',
          text: 'Flash operation failed',
          state: 'error',
          setTimeout: 60000
        });
        this.workflowService.finishUpload(false, 'Flash failed');
        return Promise.reject({ state: 'error', text: 'Upload failed' });
      }
    } catch (error: any) {
      this.cleanupWebFlashSub();
      this._builderService.isUploading = false;
      this.uploadInProgress = false;
      this.workflowService.finishUpload(false, error?.message || 'Upload failed');
      return Promise.reject({ state: 'error', text: error?.message || 'Upload failed' });
    }
  }

  /**
   * Clean up web flash progress subscription.
   */
  private cleanupWebFlashSub(): void {
    if (this.webFlashProgressSub) {
      this.webFlashProgressSub.unsubscribe();
      this.webFlashProgressSub = null;
    }
  }

  /**
* 取消当前上传过程
*/
  cancel() {
    if (!this.uploadInProgress) {
      return;
    }

    console.log("取消上传，当前streamId:", this.streamId);

    // 立即设置取消标志，阻止所有后续处理
    this.cancelled = true;
    this.uploadInProgress = false;
    this._builderService.isUploading = false;

    // 立即更新通知状态为已取消
    this.noticeService.update({
      title: "上传已取消",
      text: '上传已取消',
      state: 'warn',
      setTimeout: 55000
    });

    // 如果正在编译，取消编译
    if (this.workflowService.currentState === ProcessState.BUILDING) {
      this._builderService.cancel();
    }

    // Cancel web flash if in progress
    this.webFlasher.cancel();
    this.cleanupWebFlashSub();

    // 完成工作流状态
    this.workflowService.finishUpload(false, 'Cancelled by user');

    // 立即 reject Promise，使按钮状态快速更新
    if (this.uploadPromiseReject) {
      this.uploadPromiseReject({ state: 'warn', text: '上传已取消' });
      this.uploadPromiseReject = null;
    }
  }

  /**
   * 烧录 softdevice 到 nRF5 设备
   * 使用 upload.js 脚本进行烧录，与正常上传流程一致
   * @param softdeviceName softdevice 名称，如 "s110" 或 "none"
   * @param serialPort 串口名称
   * @returns Promise 表示烧录结果
   */
  async flashSoftdevice(softdeviceName: string, serialPort: string): Promise<{ success: boolean; message: string }> {
    return { success: false, message: 'SoftDevice flashing is not supported in web mode. Please use the desktop application.' };
  }
}

