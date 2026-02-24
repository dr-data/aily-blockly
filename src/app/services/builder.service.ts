import { Injectable } from '@angular/core';
import { ProjectService } from './project.service';
import { ActionState } from './ui.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NoticeService } from '../services/notice.service';
import { CmdOutput, CmdService } from './cmd.service';
import { CrossPlatformCmdService } from './cross-platform-cmd.service';
import { ActionService } from './action.service';
import { PlatformAdapterService } from './platform-adapter.service';


@Injectable({
  providedIn: 'root'
})
export class BuilderService {

  constructor(
    private actionService: ActionService,
    private projectService: ProjectService,
    private cmdService: CmdService,
    private crossPlatformCmdService: CrossPlatformCmdService,
    private platformAdapter: PlatformAdapterService
  ) {
    this.init();
  }

  private init(): void {
    this.projectService.boardChangeSubject.subscribe(() => {
      try {
        this.actionService.dispatch('compile-reset', {}, result => {
          console.log('编译器已重置:', result);
        });
      } catch (error) {
        console.warn('编译器重置失败:', error);
      }

      this.clearCache(this.projectService.currentProjectPath).then(() => {
        console.log('编译缓存已清除');
      }).catch(err => {
        console.warn('清除编译缓存时出错:', err);
      });
    });
  }

  /*
   * 开始编译
   */
  async build() {
    try {
      const result = await this.actionService.dispatchWithFeedback('compile-begin', {}, 600000).toPromise();
      if (!this.platformAdapter.isWindowFocused()) {
        this.platformAdapter.notify('编译', result.data?.result?.text || '');
      }
      return result.data?.result;
    } catch (error) {
      if (!this.platformAdapter.isWindowFocused()) {
        this.platformAdapter.notify('编译', '编译失败');
      }
      throw error;
    }
  }

  /*
   * 取消当前编译过程
   */
  cancel() {
    this.actionService.dispatch('compile-cancel', {}, result => {
      if (result.success) {
      } else {
      }
    });
  }

  /**
   * 触发预编译操作
   * 用于配置变更后触发自动预编译
   * @param reason 触发原因，用于日志记录
   */
  triggerPreprocess(reason: string = 'manual') {
    console.log(`触发预编译操作，原因: ${reason}`);
    this.actionService.dispatch('preprocess-trigger', { reason }, result => {
      if (result.success) {
        console.log('预编译触发成功');
      } else {
        console.warn('预编译触发失败:', result);
      }
    });
  }

  /**
   * 清除缓存 - delegates to the backend via ActionService
   * since file system operations are now server-side.
   */
  async clearCache(projectPath: string) {
    try {
      const tempPath = projectPath + '/.temp';
      console.log('清除编译缓存:', tempPath);
      await this.crossPlatformCmdService.removeItem(tempPath, true, true);
      console.log('编译缓存清除完成');
    } catch (error) {
      console.log('清除编译缓存时发生错误:', error);
    }
  }
}
