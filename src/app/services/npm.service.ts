import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from './config.service';
import { UiService } from './ui.service';
import { API } from '../configs/api.config';
import { ProjectService } from './project.service';
import { WorkflowService } from './workflow.service';
import { TranslateService } from '@ngx-translate/core';
import { NoticeService } from './notice.service';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class NpmService {
  constructor(
    private http: HttpClient,
    private configService: ConfigService,
    private uiService: UiService,
    private prjService: ProjectService,
    private workflowService: WorkflowService,
    private translate: TranslateService,
    private noticeService: NoticeService
  ) { }

  isInstalling = false;

  async init() {
    // In web SaaS mode, library management is handled server-side.
    // No IPC listener needed.
  }

  async installBoard(board: any) {
    if (typeof board === 'string') {
      board = JSON.parse(board);
    }
    this.isInstalling = true;
    this.workflowService.startInstall();

    this.noticeService.update({
      title: this.translate.instant('NPM.INSTALLING_TITLE'),
      text: this.translate.instant('NPM.INSTALLING', { name: board.name }),
      state: 'doing',
      showProgress: false,
      setTimeout: 300000
    });

    try {
      await firstValueFrom(
        this.http.post(`${environment.apiBaseUrl}/libraries/install`, {
          name: board.name,
          version: board.version,
          type: 'board',
        })
      );

      this.noticeService.update({
        title: this.translate.instant('NPM.INSTALL_COMPLETE_TITLE'),
        text: this.translate.instant('NPM.BOARD_INSTALL_COMPLETE'),
        state: 'done',
        setTimeout: 3000
      });
      this.workflowService.finishInstall(true);
    } catch (error) {
      this.noticeService.update({
        title: this.translate.instant('NPM.INSTALL_FAILED_TITLE'),
        text: this.translate.instant('NPM.INSTALL_FAILED', { name: board.name }),
        state: 'error'
      });
      this.workflowService.finishInstall(false, this.translate.instant('NPM.INSTALL_FAILED', { name: board.name }));
      throw error;
    } finally {
      this.isInstalling = false;
    }
  }

  async installBoardDeps() {
    const boardPackageJson = await this.prjService.getBoardPackageJson() || {};
    await this.installBoardDependencies(boardPackageJson);
  }

  boardDependenciesChanged = false;

  async installBoardDependencies(packageJson: any) {
    try {
      this.isInstalling = true;
      this.boardDependenciesChanged = false;
      this.workflowService.startInstall();

      const boardDependencies = packageJson.boardDependencies || {};

      for (const [key, version] of Object.entries(boardDependencies)) {
        this.noticeService.update({
          title: this.translate.instant('NPM.INSTALLING_TITLE'),
          text: this.translate.instant('NPM.INSTALLING_DEPENDENCY', { name: key }),
          state: 'doing',
          showProgress: false,
          setTimeout: 300000
        });

        try {
          await firstValueFrom(
            this.http.post(`${environment.apiBaseUrl}/libraries/install`, {
              name: key,
              version: version,
              type: 'dependency',
            })
          );
          this.boardDependenciesChanged = true;
        } catch (error) {
          console.error(`Dependency ${key} install failed:`, error);
        }
      }

      if (this.boardDependenciesChanged) {
        this.noticeService.update({
          title: this.translate.instant('NPM.INSTALL_COMPLETE_TITLE'),
          text: this.translate.instant('NPM.BOARD_DEPS_INSTALL_COMPLETE'),
          state: 'done',
          setTimeout: 3000
        });
      }
      this.workflowService.finishInstall(true);
    } catch (error) {
      console.error('Board dependency install error:', error);
      this.noticeService.update({
        title: this.translate.instant('NPM.INSTALL_FAILED_TITLE'),
        text: this.translate.instant('NPM.BOARD_DEPS_INSTALL_FAILED'),
        state: 'error'
      });
      this.workflowService.finishInstall(false, this.translate.instant('NPM.BOARD_DEPS_INSTALL_FAILED'));
    } finally {
      this.isInstalling = false;
    }
  }

  async uninstallBoardDependencies(depName: string, packageJson: any) {
    try {
      this.noticeService.update({
        title: this.translate.instant('NPM.UNINSTALLING_TITLE'),
        text: this.translate.instant('NPM.UNINSTALLING_UNUSED_DEPS'),
        state: 'doing',
        showProgress: false,
        setTimeout: 300000
      });

      const boardDependencies = packageJson.boardDependencies || {};
      for (const [name] of Object.entries(boardDependencies)) {
        try {
          await firstValueFrom(
            this.http.post(`${environment.apiBaseUrl}/libraries/uninstall`, {
              name,
              type: 'dependency',
            })
          );
        } catch (error) {
          console.error(`Dependency ${name} uninstall failed:`, error);
        }
      }

      this.noticeService.update({
        title: this.translate.instant('NPM.UNINSTALL_COMPLETE_TITLE'),
        text: this.translate.instant('NPM.DEPS_UNINSTALL_COMPLETE'),
        state: 'done',
        setTimeout: 3000
      });
    } catch (error) {
      console.error('Uninstall board dependencies error:', error);
      this.noticeService.update({
        title: this.translate.instant('NPM.UNINSTALL_FAILED_TITLE'),
        text: this.translate.instant('NPM.DEPS_UNINSTALL_FAILED'),
        state: 'error'
      });
    }
  }

  async uninstallBoard(board: any) {
    this.noticeService.update({
      title: this.translate.instant('NPM.UNINSTALLING_TITLE'),
      text: this.translate.instant('NPM.UNINSTALLING', { name: board.name }),
      state: 'doing',
      showProgress: false,
      setTimeout: 300000
    });

    await firstValueFrom(
      this.http.post(`${environment.apiBaseUrl}/libraries/uninstall`, {
        name: board.name,
        type: 'board',
      })
    );

    this.noticeService.update({
      title: this.translate.instant('NPM.UNINSTALL_COMPLETE_TITLE'),
      text: this.translate.instant('NPM.BOARD_UNINSTALL_COMPLETE'),
      state: 'done',
      setTimeout: 3000
    });
  }

  private async installPackage(packageInfo: any, type: string, version?: string) {
    if (!packageInfo || !packageInfo.name) {
      throw new Error(this.translate.instant('NPM.NAME_REQUIRED', { type: type }));
    }

    this.noticeService.update({
      title: this.translate.instant('NPM.INSTALLING_TITLE'),
      text: this.translate.instant('NPM.INSTALLING', { name: packageInfo.name }),
      state: 'doing',
      showProgress: false,
      setTimeout: 300000
    });

    try {
      await firstValueFrom(
        this.http.post(`${environment.apiBaseUrl}/libraries/install`, {
          name: packageInfo.name,
          version: version || packageInfo.version,
          type: type.toLowerCase(),
        })
      );

      this.noticeService.update({
        title: this.translate.instant('NPM.INSTALL_COMPLETE_TITLE'),
        text: this.translate.instant('NPM.INSTALL_COMPLETE', { name: packageInfo.name }),
        state: 'done',
        setTimeout: 3000
      });
    } catch (error) {
      this.noticeService.update({
        title: this.translate.instant('NPM.INSTALL_FAILED_TITLE'),
        text: this.translate.instant('NPM.INSTALL_FAILED', { name: packageInfo.name }),
        state: 'error'
      });
      throw error;
    }
  }

  async installTool(tool: any) {
    await this.installPackage(tool, this.translate.instant('NPM.TYPE_TOOL'), tool?.version);
  }

  async installSDK(sdk: any) {
    await this.installPackage(sdk, this.translate.instant('NPM.TYPE_SDK'));
  }

  async installCompiler(compiler: any) {
    await this.installPackage(compiler, this.translate.instant('NPM.TYPE_COMPILER'), compiler?.version);
  }

  private async uninstallPackage(packageInfo: any, type: string) {
    if (!packageInfo || !packageInfo.name) {
      throw new Error(this.translate.instant('NPM.NAME_REQUIRED', { type: type }));
    }

    this.noticeService.update({
      title: this.translate.instant('NPM.UNINSTALLING_TITLE'),
      text: this.translate.instant('NPM.UNINSTALLING', { name: packageInfo.name }),
      state: 'doing',
      showProgress: false,
      setTimeout: 300000
    });

    await firstValueFrom(
      this.http.post(`${environment.apiBaseUrl}/libraries/uninstall`, {
        name: packageInfo.name,
        type: type.toLowerCase(),
      })
    );

    this.noticeService.update({
      title: this.translate.instant('NPM.UNINSTALL_COMPLETE_TITLE'),
      text: this.translate.instant('NPM.UNINSTALL_COMPLETE', { name: packageInfo.name }),
      state: 'done',
      setTimeout: 3000
    });
  }

  async uninstallSDK(sdk: any) {
    await this.uninstallPackage(sdk, this.translate.instant('NPM.TYPE_SDK'));
  }

  async uninstallTool(tool: any) {
    await this.uninstallPackage(tool, this.translate.instant('NPM.TYPE_TOOL'));
  }

  async uninstallCompiler(compiler: any) {
    await this.uninstallPackage(compiler, this.translate.instant('NPM.TYPE_COMPILER'));
  }

  async getPackageVersionList(packageName: string): Promise<string[]> {
    const data = await firstValueFrom(
      this.http.get<string[]>(`${environment.apiBaseUrl}/libraries/versions/${encodeURIComponent(packageName)}`)
    );
    return Array.isArray(data) ? data : [data as any];
  }

  async getInstalledPackageList(): Promise<string[]> {
    return firstValueFrom(
      this.http.get<string[]>(`${environment.apiBaseUrl}/libraries/installed`)
    );
  }

  async installedOk(): Promise<boolean> {
    try {
      const result = await firstValueFrom(
        this.http.get<{ ok: boolean }>(`${environment.apiBaseUrl}/libraries/status`)
      );
      return result.ok;
    } catch {
      return false;
    }
  }

  list(data: any) {
    return this.http.get<ResponseModel>(API.projectList, { params: data });
  }

  search(data: any) {
    return this.http.get<SearchResponseModel>(API.projectSearch, { params: data });
  }

  async getAllInstalledLibraries(): Promise<any[]> {
    return firstValueFrom(
      this.http.get<any[]>(`${environment.apiBaseUrl}/libraries/all`)
    );
  }
}

export interface SearchResponseModel {
  objects: any[];
  time: string;
  total: number;
}

export interface ResponseModel {
  status: number;
  messages: string;
  data: any;
}
