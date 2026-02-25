import { Injectable } from '@angular/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ConfigService } from './config.service';

// 模型类型定义
export type ModelType = 'classification' | 'detection' | 'segmentation' | 'pose';

// 最近打开的模型项目
export interface RecentModelProject {
  name: string;
  nickname?: string;
  path: string;
  modelType: ModelType;
  updatedAt?: string;
}

// 训练配置接口
export interface TrainConfig {
  epochs: number;
  batchSize: number;
  learningRate: number;
  [key: string]: any;
}

// 项目元数据接口
export interface ModelProjectMeta {
  name: string;
  nickname: string;
  url: string;
  description: string;
  modelType: ModelType;
  trainConfig: TrainConfig;
  createdAt: string;
  updatedAt?: string;
  modelTrained: boolean;
}

// 分类模型数据集
export interface ClassificationDataset {
  classes: string[];
  totalSamples: number;
}

// 分类模型类别数据
export interface ClassificationClassData {
  name: string;
  enabled: boolean;
  samples: string[]; // base64 图片数据
}

// 目标检测数据集
export interface DetectionDataset {
  labels: string[];
  totalImages: number;
  totalAnnotations: number;
}

// 目标检测标注数据
export interface DetectionAnnotation {
  imageUrl: string;
  boxes: {
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
  }[];
}

// 保存项目选项
export interface SaveProjectOptions {
  projectName: string;
  projectPath: string;
  modelType: ModelType;
  trainConfig: TrainConfig;
  modelTrained: boolean;
  description?: string;
}

// 保存项目结果
export interface SaveProjectResult {
  success: boolean;
  projectPath?: string;
  error?: string;
}

@Injectable({
  providedIn: 'root'
})
export class ModelProjectService {

  constructor(
    private message: NzMessageService,
    private configService: ConfigService
  ) { }

  // ==================== 最近项目管理 ====================

  /**
   * 获取最近打开的模型训练项目列表
   */
  get recentProjects(): RecentModelProject[] {
    return this.configService.data?.recentModelProjects || [];
  }

  /**
   * 设置最近打开的模型训练项目列表
   */
  set recentProjects(data: RecentModelProject[]) {
    this.configService.data.recentModelProjects = data;
    this.configService.save();
  }

  /**
   * 添加最近打开的项目
   */
  addRecentProject(project: RecentModelProject) {
    let temp: RecentModelProject[] = [...this.recentProjects];
    // 添加到开头
    temp.unshift(project);
    // 去重（根据路径）
    temp = temp.filter((item, index) => {
      return temp.findIndex((item2) => item2.path === item.path) === index;
    });
    // 最多保留6个
    if (temp.length > 6) {
      temp.pop();
    }
    this.recentProjects = temp;
  }

  /**
   * 移除最近打开的项目
   */
  removeRecentProject(path: string) {
    let temp: RecentModelProject[] = this.recentProjects.filter(item => item.path !== path);
    this.recentProjects = temp;
  }

  // ==================== 路径和名称管理 ====================

  /**
   * 获取默认保存路径
   */
  getDefaultSavePath(): string {
    return '';
  }

  /**
   * 生成唯一的项目名称
   */
  generateProjectName(_basePath: string, prefix: string): string {
    return prefix + Date.now().toString(36);
  }

  /**
   * 选择保存路径(not available in web mode)
   */
  async selectSavePath(_currentPath: string): Promise<string | null> {
    console.warn('File selection is not available in web mode');
    return null;
  }

  /**
   * 检查项目是否存在 (not available in web mode)
   */
  checkProjectExists(_projectPath: string, _projectName: string): boolean {
    return false;
  }

  /**
   * 保存分类识别项目 (not available in web mode -- use cloud API instead)
   */
  async saveClassificationProject(
    _options: SaveProjectOptions,
    _classList: ClassificationClassData[]
  ): Promise<SaveProjectResult> {
    return { success: false, error: 'Local save is not available in web mode. Use cloud projects instead.' };
  }

  /**
   * 更新分类识别项目 (not available in web mode -- use cloud API instead)
   */
  async updateClassificationProject(
    _projectFullPath: string,
    _options: SaveProjectOptions,
    _classList: ClassificationClassData[]
  ): Promise<SaveProjectResult> {
    return { success: false, error: 'Local save is not available in web mode. Use cloud projects instead.' };
  }

  /**
   * 保存目标检测项目 (not available in web mode -- use cloud API instead)
   */
  async saveDetectionProject(
    _options: SaveProjectOptions,
    _labels: string[],
    _images: string[],
    _annotations: Map<number, any[]>
  ): Promise<SaveProjectResult> {
    return { success: false, error: 'Local save is not available in web mode. Use cloud projects instead.' };
  }

  /**
   * 更新目标检测项目 (not available in web mode -- use cloud API instead)
   */
  async updateDetectionProject(
    _projectFullPath: string,
    _options: SaveProjectOptions,
    _labels: string[],
    _images: string[],
    _annotations: Map<number, any[]>
  ): Promise<SaveProjectResult> {
    return { success: false, error: 'Local save is not available in web mode. Use cloud projects instead.' };
  }

  // ==================== 加载项目相关方法 ====================

  /**
   * 加载项目结果接口
   */
  

  /**
   * 选择并打开项目文件夹 (not available in web mode)
   */
  async selectProjectFolder(): Promise<string | null> {
    console.warn('File selection is not available in web mode');
    return null;
  }

  /**
   * 读取项目元数据 (not available in web mode)
   */
  loadProjectMeta(_projectPath: string): ModelProjectMeta | null {
    return null;
  }

  /**
   * 加载分类识别项目数据 (not available in web mode)
   */
  loadClassificationProject(_projectPath: string): {
    meta: ModelProjectMeta;
    classes: ClassificationClassData[];
  } | null {
    return null;
  }

  /**
   * 加载目标检测项目数据 (not available in web mode)
   */
  loadDetectionProject(_projectPath: string): {
    meta: ModelProjectMeta;
    labels: string[];
    images: string[];
    annotations: { image: string; boxes: any[] }[];
  } | null {
    return null;
  }
}
