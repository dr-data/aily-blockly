import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { UiService } from './ui.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { pinyin } from "pinyin-pro";
import { Router } from '@angular/router';
import { CmdService } from './cmd.service';
import { CrossPlatformCmdService } from './cross-platform-cmd.service';
import { generateDateString } from '../func/func';
import { ConfigService } from './config.service';
import { ESP32_CONFIG_MENU } from '../configs/esp32.config';
import { STM32_CONFIG_MENU } from '../configs/stm32.config';
import { NRF5_CONFIG_MENU } from '../configs/nrf5.config';
import { ActionService } from './action.service';
import { PlatformService } from './platform.service';
import { NewProjectData } from '../pages/project-new/project-new.component';
import { WorkflowService } from './workflow.service';
import { TranslateService } from '@ngx-translate/core';
import { NoticeService } from './notice.service';

// Platform path separator: always '/' in web mode
const pt: string = '/';

interface ProjectPackageData {
  name: string;
  nickname?: string;
  version?: string;
  author?: string;
  description?: string;
  path?: string;
  board?: string;
  type?: string;
  framework?: string;
  cloudId?: string; // 云端项目ID
}

@Injectable({
  providedIn: 'root',
})
export class ProjectService {

  stateSubject = new BehaviorSubject<'default' | 'loading' | 'loaded' | 'saving' | 'saved' | 'error'>('default');

  // 开发板变更事件通知，只在变更时发出
  boardChangeSubject = new Subject<void>();

  // 当前项目路径的订阅源
  private currentProjectPathSubject = new BehaviorSubject<string>('');
  currentProjectPath$ = this.currentProjectPathSubject.asObservable();

  currentPackageData: ProjectPackageData = {
    name: 'aily blockly',
  };

  projectRootPath: string;

  // 当前项目路径的 getter 和 setter
  get currentProjectPath(): string {
    return this.currentProjectPathSubject.value;
  }

  set currentProjectPath(path: string) {
    this.currentProjectPathSubject.next(path);
  }
  currentBoardConfig: any;
  // STM32选择开发板时定义引脚使用
  currentStm32Config: { board: any, variant: any, variant_h: any } = { board: null, variant: null, variant_h: null };

  constructor(
    private uiService: UiService,
    private message: NzMessageService,
    private router: Router,
    private cmdService: CmdService,
    private crossPlatformCmdService: CrossPlatformCmdService,
    private configService: ConfigService,
    private actionService: ActionService,
    private platformService: PlatformService,
    private workflowService: WorkflowService,
    private translate: TranslateService,
    private noticeService: NoticeService
  ) {
  }

  // 初始化服务，仅供main-window使用
  async init() {
    // In web mode, project root path is managed by the server
    this.projectRootPath = '';
  }

  // 检测字符串是否包含中文字符
  containsChineseCharacters(str: string): boolean {
    const chineseRegex = /[\u4e00-\u9fa5]/;
    return chineseRegex.test(str);
  }

  // 新建项目 (web mode: project creation handled by cloud API)
  async projectNew(_newProjectData: NewProjectData) {
    this.message.error('Project creation should use the cloud API in web mode');
  }

  // 打开项目
  async projectOpen(projectPath = this.currentProjectPath) {
    await this.close();
    await new Promise(resolve => setTimeout(resolve, 100));
    this.stateSubject.next('loading');

    // 更新当前项目路径和包数据
    this.currentProjectPath = projectPath;

    // In web mode, default to blockly editor; the editor will determine the correct view
    // based on project data from the cloud API
    this.router.navigate(['/main/blockly-editor'], {
      queryParams: {
        path: projectPath
      },
      replaceUrl: true
    });
  }

  // 保存项目
  save(path = this.currentProjectPath) {
    return new Promise<{ success: boolean; error?: string; path?: string }>((resolve) => {
      this.stateSubject.next('saving');
      this.actionService.dispatch('project-save', { path }, async result => {
        if (result.success) {
          this.currentPackageData = await this.getPackageJson();
          this.stateSubject.next('saved');
          resolve({ success: true, path });
        } else {
          console.warn('项目保存失败:', result.error);
          this.stateSubject.next('error');
          resolve({ success: false, error: result.error, path });
        }
      });
    });
  }


  saveAs(_path) {
    this.message.error('Save As is not available in web mode');
  }

  async close() {
    this.currentProjectPath = '';
    this.currentPackageData = {
      name: 'aily blockly',
    };
    this.stateSubject.next('default');
    this.uiService.closeTerminal();
    // this.currentProjectPath = (await window['env'].get("AILY_PROJECT_PATH")).replace('%HOMEPATH%\\Documents', window['path'].getUserDocuments());
    this.router.navigate(['/main/guide'], { replaceUrl: true });
  }

  // 通过ConfigService存储最近打开的项目
  get recentlyProjects(): any[] {
    return this.configService.data?.recentlyProjects || [];
  }

  set recentlyProjects(data) {
    this.configService.data.recentlyProjects = data;
    this.configService.save();
  }

  addRecentlyProject(data: { name: string, path: string, nickname?: string }) {
    let temp: any[] = this.recentlyProjects
    temp.unshift(data);
    temp = temp.filter((item, index) => {
      return temp.findIndex((item2) => item2.path === item.path) === index;
    });
    if (temp.length > 6) {
      temp.pop();
    }
    this.recentlyProjects = temp;
  }

  removeRecentlyProject(data: { path: string }) {
    let temp: any[] = this.recentlyProjects
    temp = temp.filter((item) => {
      return item.path !== data.path;
    });
    this.recentlyProjects = temp;
  }

  // 检查项目是否未保存
  async hasUnsavedChanges(): Promise<boolean> {
    // 如果项目尚未加载，则没有未保存的更改
    if (this.stateSubject.value === 'default' || !this.currentProjectPath) {
      return false;
    }

    return new Promise((resolve) => {
      this.actionService.dispatch('project-check-unsaved', {}, (result) => {
        console.log(result);
        resolve(result.data.hasUnsavedChanges);
      });
    });
  }

  // 获取当前项目的package.json
  async getPackageJson() {
    if (!this.currentProjectPath) {
      return null;
    }
    if (!window['fs']) {
      return this.currentPackageData || null;
    }
    const packageJsonPath = `${this.currentProjectPath}/package.json`;
    return JSON.parse(window['fs'].readFileSync(packageJsonPath, 'utf8'));
  }

  async setPackageJson(data: any) {
    if (!this.currentProjectPath) {
      throw new Error('当前项目路径未设置');
    }
    if (!window['fs']) {
      // In web mode, only update in-memory state
      this.currentPackageData = data;
      return;
    }

    // set之前重新获取最新的package.json内容，然后进行合并
    const currentPackageJson = await this.getPackageJson();
    // 对比写入内容和当前内容是否相同，如果相同则不写入
    if (JSON.stringify(currentPackageJson) === JSON.stringify(data)) {
      // console.log('package.json内容未更改，跳过写入');
      return;
    }

    if (currentPackageJson) {
      data = { ...currentPackageJson, ...data };
    }

    const packageJsonPath = `${this.currentProjectPath}/package.json`;

    try {
      // 尝试直接写入
      window['fs'].writeFileSync(packageJsonPath, JSON.stringify(data, null, 2));
    } catch (error) {
      // 如果写入失败，尝试移除只读属性后重试
      console.warn('写入package.json失败，尝试修改权限后重试:', error);
      try {
        if (window['fs'].existsSync(packageJsonPath)) {
          // 0o666 确保文件可读写
          window['fs'].chmodSync(packageJsonPath, 0o666);
          // 重试写入
          window['fs'].writeFileSync(packageJsonPath, JSON.stringify(data, null, 2));
        }
      } catch (retryError) {
        console.error('修改权限后写入仍然失败:', retryError);
        throw retryError;
      }
    }

    // 更新当前packageData
    this.currentPackageData = data;
  }

  /**
   * 添加或更新宏定义
   * @param macro 宏定义字符串，如 "BOARD_SCREEN_COMBO=501"
   */
  async addMacro(macro: string) {
    const pkg = await this.getPackageJson();
    if (!pkg.MACROS) {
      pkg.MACROS = [];
    }

    // 规范化为字符串数组（如果存储为 [[...], [...]] 则取首元素）
    const normalized: string[] = (pkg.MACROS || []).map((m: any) => {
      if (Array.isArray(m)) return String(m[0] || '').trim();
      return String(m || '').trim();
    }).filter((s: string) => s.length > 0);

    // 提取宏名称（等号前的部分），并支持无等号的宏定义
    const macroName = macro.split('=')[0];

    // 查找已有的同名项（以名称为准，不区分是否带赋值）
    const existingIndex = normalized.findIndex((entry) => {
      const entryName = entry.split('=')[0];
      return entryName === macroName;
    });

    if (existingIndex !== -1) {
      // 替换同名项
      normalized[existingIndex] = macro;
    } else {
      // 追加新宏
      normalized.push(macro);
    }

    // 在写入前再次读取最新的 package.json，防止并发写入覆盖
    const latestPkg = await this.getPackageJson();
    if (!latestPkg.MACROS) latestPkg.MACROS = [];

    // 规范化并写回到最新 pkg
    latestPkg.MACROS = normalized.map(s => [s]);

    console.log('addMacro -> normalized macros to write:', latestPkg.MACROS);
    await this.setPackageJson(latestPkg);
    console.log('✅ 添加宏定义:', macro, '当前宏列表:', latestPkg.MACROS);
  }

  /**
   * 删除宏定义
   * @param macroName 宏名称，如 "BOARD_SCREEN_COMBO"
   */
  async removeMacro(macroName: string) {
    const pkg = await this.getPackageJson();
    if (!pkg.MACROS || pkg.MACROS.length === 0) {
      return;
    }

    // 规范化为字符串数组（兼容 ['A'] 或 [['A=1']] 等存储形式）
    const normalized: string[] = (pkg.MACROS || []).map((m: any) => {
      if (Array.isArray(m)) return String(m[0] || '').trim();
      return String(m || '').trim();
    }).filter((s: string) => s.length > 0);

    // 过滤掉名称匹配的宏（既匹配 "NAME" 又匹配 "NAME=..."）
    const filtered = normalized.filter(entry => {
      const name = entry.split('=')[0];
      return name !== macroName;
    });

    // 在写入前再次读取最新的 package.json，防止并发写入覆盖
    const latestPkg = await this.getPackageJson();
    if (!latestPkg.MACROS) latestPkg.MACROS = [];

    latestPkg.MACROS = filtered.map(s => [s]);
    console.log('removeMacro -> normalized macros to write:', latestPkg.MACROS);
    await this.setPackageJson(latestPkg);
    console.log('🗑️ 删除宏定义:', macroName, '当前宏列表:', latestPkg.MACROS);
  }

  /**
   * 获取所有宏定义
   * @returns 宏定义数组，如 ["BOARD_SCREEN_COMBO=501", "BBXX"]
   */
  async getMacros(): Promise<string[]> {
    const pkg = await this.getPackageJson();
    if (!pkg.MACROS || pkg.MACROS.length === 0) {
      return [];
    }
    return (pkg.MACROS || []).map((m: any) => {
      if (Array.isArray(m)) return String(m[0] || '');
      return String(m || '');
    }).filter((s: string) => s.length > 0);
  }

  /**
   * 获取编译时的宏定义参数
   * @returns 如 "BOARD_SCREEN_COMBO=501,BBXX"
   */
  async getBuildMacrosString(): Promise<string> {
    const macros = await this.getMacros();
    return macros.join(',');
  }

  // 获取开发板名称
  async getBoardModule() {
    const prjPackageJson = await this.getPackageJson();
    return Object.keys(prjPackageJson.dependencies).find(dep => dep.startsWith('@aily-project/board-'));
  }

  // 获取开发板模块的package.json (web: managed by server)
  async getBoardPackageJson() {
    return null;
  }

  // 获取开发板配置文件board.json (web: managed by server)
  async getBoardJson(): Promise<any> {
    return null;
  }

  // 获取开发板根目录下的特殊配置文件 (web: not available)
  async getBoardFile(_fileName: string) {
    return null;
  }

  // 获取开发板特殊配置文件 (web: not available)
  async getJsonConfig(_fileName: string): Promise<any> {
    return null;
  }

  // 修改开发板配置文件board.json (web: not available)
  async setBoardJson(_data: any): Promise<void> {
    console.warn('Board config modification is not available in web mode');
  }

  // 获取开发板package路径
  async getBoardPackagePath() {
    const boardModule = await this.getBoardModule();
    if (!boardModule) {
      throw new Error('未找到开发板模块');
    }
    const boardPackagePath = `${this.currentProjectPath}/node_modules/${boardModule}`;
    return boardPackagePath;
  }

  // 获取开发板 SDK 路径 (web: managed by server)
  async getSdkPath() {
    return "";
  }

  // // 解析boards.txt并获取配置信息
  // async getBoardConfig(boardName: string, boardType: string) {

  // 解析boards.txt并获取ESP32配置信息 (web: returns null, managed by server)
  async getEsp32BoardConfig(boardName: string) {
    if (true) {
      return null;
    }
    try {
      const sdkPath = await this.getSdkPath();
      if (!sdkPath) {
        throw new Error('未找到 SDK 路径');
      }

      const boardsFilePath = `${sdkPath}/boards.txt`;
      if (!window['fs'].existsSync(boardsFilePath)) {
        throw new Error('boards.txt 文件不存在: ' + boardsFilePath);
      }

      const boardsContent = window['fs'].readFileSync(boardsFilePath, 'utf8');
      const lines = boardsContent.split('\n');

      // 查找指定开发板的配置
      const boardConfig = this.parseBoardsConfig(lines, boardName);

      if (!boardConfig) {
        throw new Error(`未找到开发板 "${boardName}" 的配置`);
      }

      // 提取需要的配置项
      const esp32Config = {
        uploadSpeed: this.extractMenuOptions(boardConfig, 'UploadSpeed'),
        uploadMode: this.extractMenuOptions(boardConfig, 'UploadMode'),
        flashMode: this.extractMenuOptions(boardConfig, 'FlashMode'),
        flashSize: this.extractMenuOptions(boardConfig, 'FlashSize'),
        partitionScheme: this.extractMenuOptions(boardConfig, 'PartitionScheme'),
        cdcOnBoot: this.extractMenuOptions(boardConfig, 'CDCOnBoot'),
        psram: this.extractMenuOptions(boardConfig, 'PSRAM')
      };

      return esp32Config;
    } catch (error) {
      console.error('获取ESP32开发板配置失败:', error);
      return null;
    }
  }

  // 解析boards.txt并获取STM32配置信息 (web: returns null)
  async getStm32BoardConfig(boardName: string) {
    if (true) {
      return null;
    }
    try {
      const sdkPath = await this.getSdkPath();
      if (!sdkPath) {
        throw new Error('未找到 SDK 路径');
      }

      const boardsFilePath = `${sdkPath}/boards.txt`;
      if (!window['fs'].existsSync(boardsFilePath)) {
        throw new Error('boards.txt 文件不存在: ' + boardsFilePath);
      }

      const boardsContent = window['fs'].readFileSync(boardsFilePath, 'utf8');
      const lines = boardsContent.split('\n');

      // 查找指定开发板的配置
      const boardConfig = this.parseBoardsConfig(lines, boardName);

      // console.log('====boardConfig:', boardConfig);

      if (!boardConfig) {
        throw new Error(`未找到开发板 "${boardName}" 的配置`);
      }

      const stm32Config = {
        board: this.extractMenuOptions(boardConfig, 'pnum'),
        usb: this.extractMenuOptions(boardConfig, 'usb'),
        // upload_method: this.extractMenuOptions(boardConfig, 'upload_method'),
      };

      // 只保留 name 字段中包含 "Generic" 的选项，其它全部去掉
      if (stm32Config.board && Array.isArray(stm32Config.board)) {
        stm32Config.board = stm32Config.board.filter(item => item.name && item.name.includes('Generic'));
      }

      return stm32Config;
    } catch (error) {
      console.error('获取STM32开发板配置失败:', error);
      return null;
    }
  }

  // 解析boards.txt文件内容，提取指定开发板的配置
  private parseBoardsConfig(lines: string[], boardName: string): { [key: string]: string } | null {
    const config: { [key: string]: string } = {};
    let foundBoard = false;
    let currentBoard = '';

    for (const line of lines) {
      const trimmedLine = line.trim();

      // 跳过空行和注释
      if (!trimmedLine || trimmedLine.startsWith('#')) {
        continue;
      }

      // 检查是否是开发板名称定义
      const nameMatch = trimmedLine.match(/^(\w+)\.name=(.+)$/);
      if (nameMatch) {
        currentBoard = nameMatch[1];
        foundBoard = (currentBoard === boardName);
        if (foundBoard) {
          config[`${currentBoard}.name`] = nameMatch[2];
        }
        continue;
      }

      // 以boardName.开头的行表示当前开发板的配置
      if (!foundBoard) {
        if (trimmedLine.startsWith(`${boardName}.`)) {
          foundBoard = true;
          currentBoard = boardName;
        }
      }

      // 如果找到了目标开发板，继续收集配置
      if (foundBoard && trimmedLine.startsWith(`${boardName}.`)) {
        const configMatch = trimmedLine.match(/^([^=]+)=(.*)$/);
        if (configMatch) {
          config[configMatch[1]] = configMatch[2];
        }
      }

      // 如果遇到了新的开发板定义且不是目标开发板，停止收集
      if (foundBoard && nameMatch && nameMatch[1] !== boardName) {
        break;
      }
    }

    return Object.keys(config).length > 0 ? config : null;
  }

  // 比较FlashMode配置是否完全匹配
  private compareFlashModeConfig(childBuild: any, currentBuild: any): boolean {
    // FlashMode相关的配置项
    const flashModeKeys = ['flash_mode', 'boot', 'boot_freq', 'flash_freq'];

    for (const key of flashModeKeys) {
      // 如果子配置中有这个键，那么必须与当前配置匹配
      if (childBuild.hasOwnProperty(key)) {
        if (childBuild[key] !== currentBuild[key]) {
          return false;
        }
      }
    }

    return true;
  }

  // 通用的配置比较方法
  private compareConfigs(childData: any, currentData: any): boolean {
    if (!childData || !currentData) {
      return false;
    }

    if (childData && currentData) {
      if (childData !== currentData) {
        return false;
      }
    }
    // // 检查build配置
    // if (childData.build && currentData.build) {
    //   for (const key of configKeys) {
    //     if (childData.build.hasOwnProperty(key)) {
    //       if (childData.build[key] !== currentData.build[key]) {
    //         return false;
    //       }
    //     }
    //   }
    // }

    // // 检查upload配置
    // if (childData.upload && currentData.upload) {
    //   const uploadKeys = Object.keys(childData.upload);
    //   for (const key of uploadKeys) {
    //     if (childData.upload[key] !== currentData.upload[key]) {
    //       return false;
    //     }
    //   }
    // }

    return true;
  }

  // 提取菜单选项
  private extractMenuOptions(boardConfig: { [key: string]: string }, menuType: string): any[] {
    const options: any[] = [];
    const boardName = Object.keys(boardConfig)[0].split('.')[0];
    const menuPrefix = `${boardName}.menu.${menuType}.`;

    // 首先收集所有选项的基本信息
    const optionDatas = new Set<string>();

    for (const key in boardConfig) {
      if (key.startsWith(menuPrefix)) {
        const remainingPath = key.replace(menuPrefix, '');
        const optionData = remainingPath.split('.')[0];

        // 只处理主选项，不处理子属性
        if (!remainingPath.includes('.') || remainingPath.split('.').length === 2) {
          optionDatas.add(optionData);
          // console.log('Found option data:', optionData);
        }
      }
    }

    // 构建选项列表，只包含key和data，key为menuType，data为optionData
    optionDatas.forEach(optionData => {
      const option = {
        name: boardConfig[`${menuPrefix}${optionData}`] || optionData,
        key: menuType,
        data: optionData,
        check: false,
        // // 其他属性 如 build.variant
        extra: {
          build: {
            variant: boardConfig[`${menuPrefix}${optionData}.build.variant`] || '',
            variant_h: boardConfig[`${menuPrefix}${optionData}.build.variant_h`] || ''
          }
        }
      }

      // console.log(`==========>>>${menuPrefix}${optionData}:`, boardConfig[`${menuPrefix}${optionData}.build.variant`] || '');
      // console.log('option:', option);

      // 清理空的配置对象
      if (Object.keys(option.data).length === 0) {
        delete option.data;
      }

      options.push(option);
    });

    // // 为每个选项构建完整的配置对象
    // optionKeys.forEach(optionKey => {
    //   const mainKey = `${menuPrefix}${optionKey}`;
    //   const optionName = boardConfig[mainKey];

    //   if (optionName) {
    //     const option = {
    //       name: optionName,
    //       key: menuType,
    //       data: {
    //         build: {},
    //         upload: {}
    //       },
    //       check: false
    //     };

    //     // 收集该选项的所有相关配置
    //     for (const key in boardConfig) {
    //       if (key.startsWith(`${menuPrefix}${optionKey}.`)) {
    //         const configPath = key.replace(`${menuPrefix}${optionKey}.`, '');
    //         const pathParts = configPath.split('.');

    //         if (pathParts.length === 2) {
    //           const category = pathParts[0]; // build 或 upload
    //           const property = pathParts[1]; // partitions, maximum_size 等

    //           if (category === 'build' || category === 'upload') {
    //             option.data[category][property] = boardConfig[key];
    //           }
    //         }
    //       }
    //     }

    //     // 清理空的配置对象
    //     if (Object.keys(option.data.build).length === 0) {
    //       delete option.data.build;
    //     }
    //     if (Object.keys(option.data.upload).length === 0) {
    //       delete option.data.upload;
    //     }
    //     if (Object.keys(option.data).length === 0) {
    //       delete option.data;
    //     }

    //     options.push(option);
    //   }
    // });
    return options;
  }

  // 更新ESP32配置菜单项
  async updateEsp32ConfigMenu(boardName: string) {
    try {
      const boardConfig = await this.getEsp32BoardConfig(boardName);
      // console.log('获取到的ESP32开发板配置:', boardConfig);

      if (!boardConfig) {
        console.warn(`无法获取开发板 "${boardName}" 的配置`);
        return null;
      }

      // 读取当前项目的package.json配置
      let currentProjectConfig: any = {};
      try {
        const packageJson = await this.getPackageJson();
        currentProjectConfig = packageJson.projectConfig || {};
      } catch (error) {
        console.warn('无法读取项目配置:', error);
      }

      // 导入ESP32_CONFIG_MENU，需要动态导入以避免循环依赖
      // const { ESP32_CONFIG_MENU } = await import('../configs/esp32.config');
      let ESP32_CONFIG_MENU_TEMP = JSON.parse(JSON.stringify(ESP32_CONFIG_MENU));

      // 更新菜单项
      ESP32_CONFIG_MENU_TEMP.forEach(menuItem => {
        if (menuItem.name === 'ESP32.UPLOAD_SPEED' && boardConfig.uploadSpeed) {
          menuItem.children = boardConfig.uploadSpeed;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.UploadSpeed) {
            menuItem.children.forEach((child: any) => {
              child.check = false; // 先清空所有选中状态
              // 使用通用比较方法检查当前配置是否匹配
              if (this.compareConfigs(child.data, currentProjectConfig.UploadSpeed)) {
                child.check = true;
              }
            });
          }
        } else if (menuItem.name === 'ESP32.UPLOAD_MODE' && boardConfig.uploadMode) {
          menuItem.children = boardConfig.uploadMode;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.UploadMode) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.UploadMode)) {
                child.check = true;
              }
            });
          }
        } else if (menuItem.name === 'ESP32.FLASH_MODE' && boardConfig.flashMode) {
          // console.log('boardConfig.flashMode:', boardConfig.flashMode);
          menuItem.children = boardConfig.flashMode;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.FlashMode) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.FlashMode)) {
                child.check = true;
              }
            });
          }
        } else if (menuItem.name === 'ESP32.FLASH_SIZE' && boardConfig.flashSize) {
          menuItem.children = boardConfig.flashSize;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.FlashSize) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.FlashSize)) {
                child.check = true;
              }
            });
          }
        } else if (menuItem.name === 'ESP32.PARTITION_SCHEME' && boardConfig.partitionScheme) {
          menuItem.children = boardConfig.partitionScheme;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.PartitionScheme) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.PartitionScheme)) {
                child.check = true;
              }
            });
          }
        } else if (menuItem.name === 'ESP32.CDC_ON_BOOT' && boardConfig.cdcOnBoot) {
          menuItem.children = boardConfig.cdcOnBoot;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.CDCOnBoot) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.CDCOnBoot)) {
                child.check = true;
              }
            });
          }
        } else if (menuItem.name === 'ESP32.PSRAM' && boardConfig.psram) {
          menuItem.children = boardConfig.psram;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.PSRAM) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.PSRAM)) {
                child.check = true;
              }
            });
          }
        }
      });
      return ESP32_CONFIG_MENU_TEMP;
    } catch (error) {
      console.error('更新ESP32配置菜单失败:', error);
      return null;
    }
  }

  // 更新STM32配置菜单项
  async updateStm32ConfigMenu(boardName: string) {
    try {
      const boardConfig = await this.getStm32BoardConfig(boardName);

      if (!boardConfig) {
        console.warn(`无法获取开发板 "${boardName}" 的配置`);
        return null;
      }

      // 读取当前项目的package.json配置
      let currentProjectConfig: any = {};
      let packageJson: any = {};
      try {
        packageJson = await this.getPackageJson();
        currentProjectConfig = packageJson.projectConfig || {};
      } catch (error) {
        console.warn('无法读取项目配置:', error);
      }

      let STM32_CONFIG_MENU_TEMP = JSON.parse(JSON.stringify(STM32_CONFIG_MENU));

      // 更新菜单项
      STM32_CONFIG_MENU_TEMP.forEach(menuItem => {
        if (menuItem.name === 'STM32.BOARD' && boardConfig.board) {
          menuItem.children = boardConfig.board;
          // 根据当前项目配置设置check状态
          // console.log('menuItem.children:', menuItem.children);
          if (currentProjectConfig.pnum) {
            menuItem.children.forEach((child: any) => {
              child.check = false; // 先清空所有选中状态
              if (this.compareConfigs(child.data, currentProjectConfig.pnum)) {
                child.check = true;
                // console.log('=============================================');
                // console.log('child:', child);
                this.currentStm32Config.board = child.data;
                this.currentStm32Config.variant = child.extra?.build.variant || null;
                this.currentStm32Config.variant_h = child.extra?.build.variant_h || null;
                // console.log('Selected STM32 pin config:', this.currentStm32Config);
                // console.log('=============================================');
              }
            });
          } else {
            // 如果项目配置中没有pnum，则默认选中第一个
            if (menuItem.children.length > 0) {
              menuItem.children[0].check = true;
              packageJson['projectConfig'] = packageJson['projectConfig'] || {};
              packageJson['projectConfig']['pnum'] = menuItem.children[0].data;
              // 更新项目配置
              this.setPackageJson(packageJson);
              this.compareStm32PinConfig(menuItem.children[0]);
            }
          }
        } else if (menuItem.name === 'STM32.USB' && boardConfig.usb) {
          menuItem.children = boardConfig.usb;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.usb) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.usb)) {
                child.check = true;
              }
            });
          }
          // } else if (menuItem.name === 'STM32.UPLOAD_METHOD' && boardConfig.upload_method) {
          //   menuItem.children = boardConfig.upload_method;
          //   // 根据当前项目配置设置check状态
          //   if (currentProjectConfig.upload_method) {
          //     menuItem.children.forEach((child: any) => {
          //       child.check = false;
          //       if (this.compareConfigs(child.data, currentProjectConfig.upload_method)) {
          //         child.check = true;
          //       }
          //     });
          //   }
        }
      });
      return STM32_CONFIG_MENU_TEMP;
    } catch (error) {
      console.error('更新STM32配置菜单失败:', error);
      return null;
    }
  }

  // 解析boards.txt并获取nRF5配置信息 (web: returns null)
  async getNrf5BoardConfig(boardName: string) {
    if (true) {
      return null;
    }
    try {
      const sdkPath = await this.getSdkPath();
      if (!sdkPath) {
        throw new Error('未找到 SDK 路径');
      }

      const boardsFilePath = `${sdkPath}/boards.txt`;
      if (!window['fs'].existsSync(boardsFilePath)) {
        throw new Error('boards.txt 文件不存在: ' + boardsFilePath);
      }

      const boardsContent = window['fs'].readFileSync(boardsFilePath, 'utf8');
      const lines = boardsContent.split('\n');

      // 查找指定开发板的配置
      const boardConfig = this.parseBoardsConfig(lines, boardName);

      if (!boardConfig) {
        throw new Error(`未找到开发板 "${boardName}" 的配置`);
      }

      // 提取nRF5需要的配置项
      const nrf5Config = {
        softdevice: this.extractMenuOptions(boardConfig, 'softdevice'),
      };

      return nrf5Config;
    } catch (error) {
      console.error('获取nRF5开发板配置失败:', error);
      return null;
    }
  }

  // 更新nRF5配置菜单项
  async updateNrf5ConfigMenu(boardName: string) {
    try {
      const boardConfig = await this.getNrf5BoardConfig(boardName);

      if (!boardConfig) {
        console.warn(`无法获取开发板 "${boardName}" 的配置`);
        return null;
      }

      // 读取当前项目的package.json配置
      let currentProjectConfig: any = {};
      try {
        const packageJson = await this.getPackageJson();
        currentProjectConfig = packageJson.projectConfig || {};
      } catch (error) {
        console.warn('无法读取项目配置:', error);
      }

      let NRF5_CONFIG_MENU_TEMP = JSON.parse(JSON.stringify(NRF5_CONFIG_MENU));

      // 更新菜单项
      NRF5_CONFIG_MENU_TEMP.forEach(menuItem => {
        if (menuItem.name === 'NRF5.SOFTDEVICE' && boardConfig.softdevice) {
          menuItem.children = boardConfig.softdevice;
          // 根据当前项目配置设置check状态
          if (currentProjectConfig.softdevice) {
            menuItem.children.forEach((child: any) => {
              child.check = false;
              if (this.compareConfigs(child.data, currentProjectConfig.softdevice)) {
                child.check = true;
              }
            });
          }
        }
      });

      return NRF5_CONFIG_MENU_TEMP;
    } catch (error) {
      console.error('更新nRF5配置菜单失败:', error);
      return null;
    }
  }

  /**
   * 获取 softdevice hex 文件路径
   * 路径格式: {appDataPath}/sdk/nrf5_{version}/cores/nRF5/SDK/components/softdevice/{softdevice}/hex/{softdevice}_nrf51_2.0.0_softdevice.hex
   * @param softdeviceName softdevice 名称，如 "s110" 或 "none"
   * @returns softdevice hex 文件路径，如果不存在则返回 null
   */
  async getSoftdeviceHexPath(softdeviceName: string): Promise<string | null> {
    if (!window['path'] || !window['fs']) {
      return null;
    }
    try {
      // 获取 SDK 路径
      const sdkPath = await this.getSdkPath();
      if (!sdkPath) {
        console.error('未找到 SDK 路径');
        return null;
      }

      // 构建 softdevice 目录路径
      // 路径: sdk/nrf5_x.x.x/cores/nRF5/SDK/components/softdevice/{softdevice}/hex/
      const softdeviceDir = window['path'].join(
        sdkPath,
        'cores',
        'nRF5',
        'SDK',
        'components',
        'softdevice',
        softdeviceName,
        'hex'
      );

      console.log('Softdevice 目录路径:', softdeviceDir);

      if (!window['fs'].existsSync(softdeviceDir)) {
        console.error('Softdevice 目录不存在:', softdeviceDir);
        return null;
      }

      // 查找 hex 文件
      const files = window['fs'].readdirSync(softdeviceDir);
      const hexFile = files.find((file: string) => file.endsWith('.hex'));

      if (!hexFile) {
        console.error('未找到 hex 文件:', softdeviceDir);
        return null;
      }

      const hexPath = window['path'].join(softdeviceDir, hexFile);
      console.log('Softdevice hex 文件路径:', hexPath);
      return hexPath;
    } catch (error) {
      console.error('获取 softdevice hex 路径失败:', error);
      return null;
    }
  }

  // 比较stm32引脚配置 (web: not available, managed by server)
  async compareStm32PinConfig(_pinConfig: any): Promise<boolean> {
    return false;
  }

  // 根据传入的引脚信息解析引脚配置 如STM32F1xx/F100C(4-6)T
  async getVariantConfig(variant: string, variant_h: string) {
    if (!window['fs']) {
      return null;
    }
    try {
      const sdkPath = await this.getSdkPath();
      if (!sdkPath) {
        throw new Error('未找到 SDK 路径');
      }

      const variantFilePath = `${sdkPath}/variants/${variant}/${variant_h}`;
      // console.log('variantFilePath:', variantFilePath);
      if (!window['fs'].existsSync(variantFilePath)) {
        throw new Error('引脚配置文件不存在: ' + variantFilePath);
      }

      const variantContent = window['fs'].readFileSync(variantFilePath, 'utf8');

      return this.parseVariantConfig(variantContent);
    } catch (error) {
      console.error('解析STM32引脚配置失败:', error);
    }
  }

  private parseVariantConfig(content: string): any {
    const analogPins: any[] = [];
    const digitalPins: any[] = [];
    const i2cPins: any = { Wire: [] };
    const spiPins: any = { SPI: [] };

    const lines = content.split(/\r?\n/);
    const digitalSet = new Set<string>();
    const i2cMap: any = {};
    const spiMap: any = {};

    // 宽松匹配多种 define 写法：PA0 PIN_A0 或 PIN_A0 PA0 等
    const analogRe1 = /^\s*#\s*define\s+([A-Z]{1,3}\d{1,3})\s+(PIN_A\d+)\b/; // PA0  PIN_A0
    const analogRe2 = /^\s*#\s*define\s+(PIN_A\d+)\s+([A-Z]{1,3}\d{1,3})\b/; // PIN_A0 PA0

    const digitalRe1 = /^\s*#\s*define\s+([A-Z]{1,3}\d{1,3})\s+(\d+|PIN_A\d+)\b/; // PA1  1  或 PA1 PIN_A0
    const digitalRe2 = /^\s*#\s*define\s+(PIN_[A-Z0-9_]+)\s+(\d+|[A-Z]{1,3}\d{1,3})\b/; // PIN_LED 13 或 PIN_A0 PA0

    const i2cRe = /^\s*#\s*define\s+PIN_WIRE_(SDA|SCL)\s+([A-Z]{1,3}\d{1,3})\b/;
    const i2cReAlt = /^\s*#\s*define\s+([A-Z]{1,3}\d{1,3})\s+PIN_WIRE_(SDA|SCL)\b/;

    const spiRe = /^\s*#\s*define\s+PIN_SPI_(SS\d*|MOSI|MISO|SCK)\s+([A-Z]{1,3}\d{1,3})\b/;
    const spiReAlt = /^\s*#\s*define\s+([A-Z]{1,3}\d{1,3})\s+PIN_SPI_(SS\d*|MOSI|MISO|SCK)\b/;

    for (const line of lines) {
      // 去掉行尾注释
      const pureLine = line.replace(/\/\/.*$/, '').replace(/\/\*.*\*\/\s*$/, '');

      // analog
      let m = analogRe1.exec(pureLine) || analogRe2.exec(pureLine);
      if (m) {
        // 统一为 [pinMacro, port]，优先保留 PIN_Ax 做第一个元素以兼容 gen_boards 输出
        if (m[1].startsWith('PIN_A')) {
          analogPins.push([m[1], m[2]]);
        } else {
          analogPins.push([m[2], m[1]]);
        }
      }

      // digital
      m = digitalRe1.exec(pureLine) || digitalRe2.exec(pureLine);
      if (m) {
        // m[1] 是名字或 PIN_ 前缀，根据捕获组位置不同处理
        let name = m[1];
        let val = m[2];
        // 如果捕获到 PIN_* 在第一位（digitalRe2），将 name 与 val 调换以保持一致
        if (name.startsWith('PIN_')) {
          // 如果包含SPI WIRE SERIAL等关键字，则跳过
          if (name.includes('PIN_SPI_') || name.includes('PIN_WIRE_') || name.includes('PIN_SERIAL_')) {
            continue;
          }
          // 保证唯一性，使用宏名或引脚名作为标识
          const display = name;
          if (!digitalSet.has(display)) {
            digitalSet.add(display);
            digitalPins.push([display, display]);
          }
        } else {
          const display = name;
          if (!digitalSet.has(display)) {
            digitalSet.add(display);
            digitalPins.push([display, display]);
          }
        }
      }

      // i2c
      m = i2cRe.exec(pureLine);
      if (m) {
        i2cMap[m[1]] = m[2];
      } else {
        m = i2cReAlt.exec(pureLine);
        if (m) {
          i2cMap[m[2]] = m[1]; // alt captures port then PIN_WIRE_x
        }
      }

      // spi
      m = spiRe.exec(pureLine);
      if (m) {
        let key = m[1];
        if (key.startsWith('SS')) key = 'SS';
        spiMap[key] = m[2];
      } else {
        m = spiReAlt.exec(pureLine);
        if (m) {
          let key = m[2];
          if (key.startsWith('SS')) key = 'SS';
          spiMap[key] = m[1];
        }
      }
    }

    // i2c 输出顺序 SDA, SCL
    if (i2cMap['SDA']) i2cPins.Wire.push(['SDA', i2cMap['SDA']]);
    if (i2cMap['SCL']) i2cPins.Wire.push(['SCL', i2cMap['SCL']]);

    // SPI 输出固定顺序 MOSI, MISO, SCK, SS
    const spiOrder = ['MOSI', 'MISO', 'SCK', 'SS'];
    for (const k of spiOrder) {
      if (spiMap[k]) spiPins.SPI.push([k, spiMap[k]]);
    }

    // 结果格式与 gen_boards.js 相同
    return {
      analogPins,
      digitalPins,
      pwmPins: digitalPins,
      servoPins: digitalPins,
      interruptPins: digitalPins,
      i2cPins,
      spiPins
    };
  }

  private parseGenericConfig(config: string): string {
    // 匹配 GENERIC_F100C4TX、GENERIC_F103CB、GENERIC_F407VG 等格式
    // 识别后 输出F1XXC、F4XXV等格式
    // const match = config.match(/GENERIC_([A-Z])(\d{1,2})\d*[A-Z]?([A-Z])/i);
    // const match = config.match(/GENERIC_([A-Z])(\d?)\d*[A-Z]?([A-Z])/i);
    const match = config.match(/GENERIC_([A-Z])(\d)\d*([A-Z])/i);
    if (match) {
      // match[1] 提取主系列（如 F）
      // match[2] 提取数字部分（如 1、4、7、0）
      // match[3] 提取主型号字母（如 C、V、Z、F）
      return `${match[1]}${match[2]}XX${match[3]}`.toUpperCase();
    }
    console.warn('无法解析 GENERIC 配置:', config);
    return config; // 如果无法解析，返回原始字符串
  }

  // 获取项目配置
  async getProjectConfig() {
    try {
      const packageJson = await this.getPackageJson();
      if (!packageJson || !packageJson.projectConfig) {
        return {};
      }

      return packageJson.projectConfig;
    } catch (error) {
      console.info('获取项目配置失败:', error);
      return {}
    }
  }

  async changeBoard(boardInfo: { "name": string, "version": string }) {
    if (!window['fs'] || !window['path']) {
      this.message.error('Board switching is not available in web mode');
      return;
    }
    try {
      if (!this.currentProjectPath) {
        throw new Error('当前项目路径未设置');
      }
      // 0. 保存当前项目
      this.save();
      this.message.loading(this.translate.instant('PROJECT.SWITCHING_BOARD'), { nzDuration: 5000 });

      // 记录开发板使用次数
      this.configService.recordBoardUsage(boardInfo.name);

      // 1. 先获取项目package.json中的board依赖，如@aily-project/board-xxxx，然后npm uninstall移除这个board依赖
      const currentBoardModule = await this.getBoardModule();
      if (currentBoardModule) {
        console.log('卸载当前开发板模块:', currentBoardModule);
        this.uiService.updateFooterState({ state: 'doing', text: this.translate.instant('PROJECT.UNINSTALLING_CURRENT_BOARD') });
        await this.cmdService.runAsync(`npm uninstall ${currentBoardModule}`, this.currentProjectPath);
      }
      // 2. npm install 安装boardInfo.name@boardInfo.version
      const newBoardPackage = `${boardInfo.name}@${boardInfo.version}`;
      console.log('安装新开发板模块:', newBoardPackage);
      this.uiService.updateFooterState({ state: 'doing', text: this.translate.instant('PROJECT.INSTALLING_NEW_BOARD') });
      await this.cmdService.runAsync(`npm install ${newBoardPackage}`, this.currentProjectPath);

      // 2.5. 获取新开发板的模板并更新package.json
      console.log('更新项目配置文件...');
      this.uiService.updateFooterState({ state: 'doing', text: this.translate.instant('PROJECT.UPDATING_PROJECT_CONFIG') });
      
      // 读取当前package.json保留项目基本信息
      const currentPackageJson = await this.getPackageJson();
      
      // 获取新开发板的模板package.json
      const appDataPath = window['path'].getAppDataPath();
      const templatePath = `${appDataPath}${pt}node_modules${pt}${boardInfo.name}${pt}template`;
      const templatePackageJsonPath = `${templatePath}${pt}package.json`;
      
      if (window['fs'].existsSync(templatePackageJsonPath)) {
        // 读取模板package.json
        const templatePackageJson = JSON.parse(window['fs'].readFileSync(templatePackageJsonPath, 'utf8'));
        
        // 合并配置：保留当前项目的基本信息，使用新开发板的依赖和配置
        const newPackageJson = {
          ...templatePackageJson,
          name: currentPackageJson.name, // 保留项目名称
          nickname: currentPackageJson.nickname, // 保留昵称
          author: currentPackageJson.author, // 保留作者
          description: currentPackageJson.description, // 保留描述
          dependencies: {
            // 从模板获取新的开发板依赖和基础库
            ...templatePackageJson.dependencies,
            // 保留当前项目的非开发板依赖（过滤掉 @aily-project/board-* 包）
            ...Object.fromEntries(
              Object.entries(currentPackageJson.dependencies || {})
                .filter(([key]) => !key.startsWith('@aily-project/board-'))
            ),
          },
          // 不保留其他自定义配置
          // ...(currentPackageJson.projectConfig && { projectConfig: currentPackageJson.projectConfig }),
          // ...(currentPackageJson.cloudId && { cloudId: currentPackageJson.cloudId }),
        };
        
        // 写入新的package.json
        window['fs'].writeFileSync(`${this.currentProjectPath}/package.json`, JSON.stringify(newPackageJson, null, 2));
        console.log('package.json 更新完成');
      } else {
        console.warn('未找到新开发板的模板package.json，跳过配置更新');
      }

      // 3. 重新加载项目
      console.log('重新加载项目...');
      await this.projectOpen(this.currentProjectPath);

      // 触发开发板变更事件
      this.boardChangeSubject.next();

      this.uiService.updateFooterState({ state: 'done', text: this.translate.instant('PROJECT.BOARD_SWITCH_COMPLETE') });
      this.message.success(this.translate.instant('PROJECT.BOARD_SWITCH_SUCCESS'), { nzDuration: 3000 });
    } catch (error) {
      console.error('切换开发板失败:', error);
      this.message.error(this.translate.instant('PROJECT.BOARD_SWITCH_FAILED') + error.message);
    }
  }

  generateUniqueProjectName(prjPath, prefix = 'project_'): string {
    const baseDateStr = generateDateString();
    prefix = prefix + baseDateStr;

    // In web mode, no local filesystem to check — just return first candidate
    if (!window['path']?.isExists) {
      return prefix + 'a';
    }

    const pt = this.platformService.getPlatformSeparator();

    // 尝试使用字母后缀 a-z
    for (let charCode = 97; charCode <= 122; charCode++) {
      const suffix = String.fromCharCode(charCode);
      const projectName: string = prefix + suffix;
      const projectPath = prjPath + pt + projectName;

      if (!window['path'].isExists(projectPath)) {
        return projectName;
      }
    }

    // 如果所有字母都已使用，则使用数字后缀
    let numberSuffix = 0;
    while (true) {
      const projectName = prefix + 'a' + numberSuffix;
      const projectPath = prjPath + pt + projectName;

      if (!window['path'].isExists(projectPath)) {
        return projectName;
      }

      numberSuffix++;

      // 安全检查，防止无限循环
      if (numberSuffix > 1000) {
        return prefix + 'a' + Date.now(); // 极端情况下使用时间戳
      }
    }
  }

  /**
   * 获取当前项目的构建路径
   * @returns 返回构建路径
   */
  async getBuildPath(): Promise<string> {
    if (!window['path'] || !window['tools']) {
      return '';
    }
    const sketchPath = window['path'].join(
      this.currentProjectPath,
      '.temp',
      'sketch',
      'sketch.ino'
    );
    const sketchName = window['path'].basename(sketchPath, '.ino');

    // 为了避免不同项目的同名sketch冲突,使用项目路径的MD5哈希值
    const projectPathMD5 = (await window['tools'].calculateMD5(sketchPath)).substring(0, 8); // 只取前8位MD5值
    const uniqueSketchName = `${sketchName}_${projectPathMD5}`;

    // 使用统一的构建路径获取方法
    return window['path'].join(
      window['path'].getAilyBuilderBuildPath(),
      uniqueSketchName
    );
  }

  // ==================== Web mode project import/export ====================

  /**
   * Import a .abi project file in web mode using the File API.
   * Triggers a file input dialog and parses the selected .abi file.
   * @returns The parsed project JSON data, or null if cancelled/failed.
   */
  async webImportProject(): Promise<any | null> {
    // Web-only method

    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.abi';
      input.style.display = 'none';

      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }

        try {
          const text = await file.text();
          const projectData = JSON.parse(text);
          resolve(projectData);
        } catch (err) {
          console.error('[ProjectService] Failed to import .abi file:', err);
          this.message.error(this.translate.instant('PROJECT.IMPORT_FAILED') || 'Failed to import project file');
          resolve(null);
        } finally {
          input.remove();
        }
      };

      input.oncancel = () => {
        input.remove();
        resolve(null);
      };

      document.body.appendChild(input);
      input.click();
    });
  }

  /**
   * Export a project as a .abi file in web mode using the File API.
   * Creates a downloadable blob and triggers a browser download.
   * @param projectData The project data to export (JSON-serializable object).
   * @param fileName Optional file name (defaults to project name + .abi).
   */
  webExportProject(projectData: any, fileName?: string) {
    // Web-only method

    const name = fileName || `${this.currentPackageData?.name || 'project'}.abi`;
    const jsonStr = JSON.stringify(projectData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();

    // Cleanup
    setTimeout(() => {
      URL.revokeObjectURL(url);
      anchor.remove();
    }, 100);
  }
}
