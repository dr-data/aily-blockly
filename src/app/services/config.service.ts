import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { API, setServerUrl, setRegistryUrl, setToolWebUrl } from '../configs/api.config';

@Injectable({
  providedIn: 'root',
})
export class ConfigService {

  // CDN URL for boards/libraries data (fallback for web mode)
  private readonly WEB_RESOURCE_URL = '/cdn-resources';

  data: AppConfig | any = {};

  // Data loading state flag
  private _isDataReady = false;

  /**
   * Check if boards and libraries data has been loaded
   */
  get isDataReady(): boolean {
    if (!this._isDataReady) return false;
    const ready = (this.boardDict && Object.keys(this.boardDict).length > 0) &&
           (this.libraryDict && Object.keys(this.libraryDict).length > 0);
    if (!ready) {
      console.log('[ConfigService] isDataReady=false', {
        boardDictSize: Object.keys(this.boardDict || {}).length,
        libraryDictSize: Object.keys(this.libraryDict || {}).length
      });
    }
    return ready;
  }

  constructor(
    private http: HttpClient
  ) { }

  async init() {
    console.log('[ConfigService] Web mode, loading boards/libraries data from remote');

    // Load region config from localStorage or API for web mode
    this.loadWebRegionConfig();

    try {
      const [boardList, libraryList] = await Promise.all([
        this.loadBoardList(),
        this.loadLibraryList()
      ]);
      this.boardList = boardList;
      this.boardList.forEach(board => { this.boardDict[board.name] = board; });
      this.libraryList = libraryList;
      this.libraryList.forEach(library => { this.libraryDict[library.name] = library; });
      console.log(`[ConfigService] Web mode loading complete: ${this.boardList.length} boards, ${this.libraryList.length} libraries`);
    } catch (e) {
      console.error('[ConfigService] Web mode failed to load boards/libraries:', e);
    }
    this._isDataReady = true;
  }

  get_lang_filename(lang: string) {
    if (!lang) lang = 'zh_cn';
    else if(lang.toLowerCase() == 'zh-cn' || lang.toLowerCase() == 'zh_cn') lang = 'zh_cn';
    else if(lang.toLowerCase() == 'zh-hk' || lang.toLowerCase() == 'zh_hk') lang = 'zh_hk';
    else if(lang.startsWith('en_') || lang.startsWith('en-')) lang = 'en';
    else if(lang.startsWith('fr_') || lang.startsWith('fr-')) lang = 'fr';
    else if(lang.startsWith('de_') || lang.startsWith('de-')) lang = 'de';
    else if(lang.startsWith('pt_') || lang.startsWith('pt-')) lang = 'pt';
    else lang = lang.toLowerCase();

    return lang;
  }

  /**
   * Load region configuration in web mode from localStorage,
   * then attempt to fetch full config from the API.
   */
  private loadWebRegionConfig() {
    // Default region config for web mode
    const defaultRegions = {
      cn: {
        name: '中国',
        api_server: 'https://api.aily.pro',
        tool_web: 'https://tool.aily.pro',
        npm_registry: 'https://registry.diandeng.tech',
        resource: '/cdn-resources',
        updater: '',
        enabled: true,
      },
      global: {
        name: 'Global',
        api_server: 'https://api.aily.pro',
        tool_web: 'https://tool.aily.pro',
        npm_registry: 'https://registry.diandeng.tech',
        resource: '/cdn-resources',
        updater: '',
        enabled: true,
      },
    };

    // Initialize data.regions if not set
    if (!this.data.regions) {
      this.data.regions = defaultRegions;
    }

    // Restore saved region from localStorage
    const savedRegion = localStorage.getItem('aily_region');
    const regionKey = savedRegion && this.data.regions[savedRegion] ? savedRegion : (this.data.region || 'cn');
    this.data.region = regionKey;

    const regionConfig = this.data.regions[regionKey];
    if (regionConfig) {
      setRegistryUrl(regionConfig.npm_registry);
      setServerUrl(regionConfig.api_server);
      if (regionConfig.tool_web) {
        setToolWebUrl(regionConfig.tool_web);
      }
    }

    console.log(`[ConfigService] Web mode region loaded: ${regionKey}`);

    // Try to fetch full config from API asynchronously (non-blocking)
    this.http.get<any>(`${API.login.replace('/api/v1/auth/login', '/api/v1/config')}`).subscribe({
      next: (config) => {
        if (config?.regions) {
          this.data.regions = { ...this.data.regions, ...config.regions };
          // Re-apply region config in case server provided updated URLs
          const currentRegion = this.data.region || 'cn';
          const updatedConfig = this.data.regions[currentRegion];
          if (updatedConfig) {
            setRegistryUrl(updatedConfig.npm_registry);
            setServerUrl(updatedConfig.api_server);
            if (updatedConfig.tool_web) {
              setToolWebUrl(updatedConfig.tool_web);
            }
          }
          console.log('[ConfigService] Web mode region config updated from API');
        }
      },
      error: () => {
        // Silently ignore - we have default/localStorage config
      },
    });
  }

  /**
   * Reload configuration. In web mode this re-initializes from remote sources.
   * Kept for API compatibility with components that call load() in Electron code paths.
   */
  async load() {
    // In web mode, re-run init to refresh data from remote
    await this.init();
  }

  async save() {
    // In web mode, config is persisted via localStorage for region and API calls for user prefs
    // No-op for now; specific settings (like region) are saved individually
  }

  /**
   * Get current region configuration
   */
  getCurrentRegionConfig() {
    if (!this.data?.regions) return null;
    const region = this.data.region || 'cn';
    return this.data.regions[region] || this.data.regions['cn'] || null;
  }

  /**
   * Get current region resource URL
   */
  getCurrentResourceUrl(): string {
    const config = this.getCurrentRegionConfig();
    if (config?.resource) return config.resource;
    // Fallback for web mode (no region config loaded)
    return this.WEB_RESOURCE_URL;
  }

  /**
   * Get current region NPM Registry URL
   */
  getCurrentNpmRegistry(): string {
    return this.getCurrentRegionConfig()?.npm_registry || '';
  }

  /**
   * Get current region API Server URL
   */
  getCurrentApiServer(): string {
    return this.getCurrentRegionConfig()?.api_server || '';
  }

  /**
   * Get current region Updater URL
   */
  getCurrentUpdaterUrl(): string {
    return this.getCurrentRegionConfig()?.updater || '';
  }

  /**
   * Get all available region list
   */
  getRegionList(): Array<{key: string, name: string, enabled: boolean}> {
    if (!this.data.regions) return [];
    return Object.keys(this.data.regions).map(key => ({
      key,
      name: this.data.regions[key].name,
      enabled: this.data.regions[key].enabled !== false
    }));
  }

  /**
   * Get enabled region list
   */
  getEnabledRegionList(): Array<{key: string, name: string, enabled: boolean}> {
    return this.getRegionList().filter(region => region.enabled);
  }

  /**
   * Set current region
   */
  async setRegion(regionKey: string) {
    if (this.data.regions && this.data.regions[regionKey]) {
      this.data.region = regionKey;
      const regionConfig = this.data.regions[regionKey];

      // Update API config module cache
      setRegistryUrl(regionConfig.npm_registry);
      setServerUrl(regionConfig.api_server);
      setToolWebUrl(regionConfig.tool_web);

      // Persist region selection to localStorage
      localStorage.setItem('aily_region', regionKey);
    }
  }

  boardList = [];
  boardDict = {};
  async loadBoardList(): Promise<any[]> {
    const primaryUrl = this.getCurrentResourceUrl() + '/boards.json';
    const fallbackUrl = this.WEB_RESOURCE_URL + '/boards.json';
    const urls = primaryUrl !== fallbackUrl ? [primaryUrl, fallbackUrl] : [primaryUrl];
    for (const url of urls) {
      try {
        const result: any = await lastValueFrom(
          this.http.get(url, { responseType: 'json' })
        );
        return result;
      } catch (error) {
        console.warn('Failed to load boards from', url, error);
      }
    }
    return [];
  }

  libraryList = [];
  libraryDict = {};
  async loadLibraryList(): Promise<any[]> {
    const primaryUrl = this.getCurrentResourceUrl() + '/libraries.json';
    const fallbackUrl = this.WEB_RESOURCE_URL + '/libraries.json';
    const urls = primaryUrl !== fallbackUrl ? [primaryUrl, fallbackUrl] : [primaryUrl];
    for (const url of urls) {
      try {
        const result: any = await lastValueFrom(
          this.http.get(url, { responseType: 'json' })
        );
        return result;
      } catch (error) {
        console.warn('Failed to load libraries from', url, error);
      }
    }
    return [];
  }

  // ==================== New format index (structured data) ====================
  boardIndex: any[] = [];
  libraryIndex: any[] = [];
  private _hardwareIndexLoaded = false;

  /**
   * Load hardware index data for AI tools (boardIndex and libraryIndex)
   * Lazy-loaded to reduce startup time
   */
  async loadHardwareIndexForAI(): Promise<void> {
    if (this._hardwareIndexLoaded) {
      console.log('[ConfigService] Hardware index already loaded, skipping');
      return;
    }

    console.log('[ConfigService] Loading AI hardware index...');

    // Web mode: load directly from remote
    const [boardIndex, libraryIndex] = await Promise.all([
      this.loadBoardIndex(),
      this.loadLibraryIndex()
    ]);
    if (boardIndex.length > 0) {
      this.boardIndex = boardIndex;
    }
    if (libraryIndex.length > 0) {
      this.libraryIndex = libraryIndex;
    }

    this._hardwareIndexLoaded = true;
    console.log('[ConfigService] AI hardware index loaded, boardIndex:', this.boardIndex?.length, 'libraryIndex:', this.libraryIndex?.length);
  }

  /**
   * Check if hardware index has been loaded
   */
  get isHardwareIndexLoaded(): boolean {
    return this._hardwareIndexLoaded;
  }

  async loadBoardIndex(): Promise<any[]> {
    try {
      let response: any = await lastValueFrom(
        this.http.get(this.getCurrentResourceUrl() + '/boards-index.json', {
          responseType: 'json',
        }),
      );
      if (Array.isArray(response)) {
        return response;
      } else if (response && response.boards && Array.isArray(response.boards)) {
        return response.boards;
      }
      return [];
    } catch (error) {
      console.warn('boards-index.json not available:', error);
      return [];
    }
  }

  async loadLibraryIndex(): Promise<any[]> {
    try {
      let response: any = await lastValueFrom(
        this.http.get(this.getCurrentResourceUrl() + '/libraries-index.json', {
          responseType: 'json',
        }),
      );
      if (Array.isArray(response)) {
        return response;
      } else if (response && response.libraries && Array.isArray(response.libraries)) {
        return response.libraries;
      }
      return [];
    } catch (error) {
      console.warn('libraries-index.json not available:', error);
      return [];
    }
  }

  /**
   * Record board usage count
   */
  recordBoardUsage(boardName: string) {
    if (!this.data.boardUsageCount) {
      this.data.boardUsageCount = {};
    }

    this.data.boardUsageCount[boardName] = (this.data.boardUsageCount[boardName] || 0) + 1;

    // In web mode, persist to localStorage
    try {
      localStorage.setItem('aily_board_usage', JSON.stringify(this.data.boardUsageCount));
    } catch (e) {
      // Silently ignore storage errors
    }
  }

  /**
   * Get board usage count
   */
  getBoardUsageCount(boardName: string): number {
    // Restore from localStorage if not in memory
    if (!this.data.boardUsageCount) {
      try {
        const stored = localStorage.getItem('aily_board_usage');
        if (stored) {
          this.data.boardUsageCount = JSON.parse(stored);
        }
      } catch (e) {
        // ignore
      }
    }
    return this.data.boardUsageCount?.[boardName] || 0;
  }

  /**
   * Get all board usage counts
   */
  getAllBoardUsageCount(): Record<string, number> {
    if (!this.data.boardUsageCount) {
      try {
        const stored = localStorage.getItem('aily_board_usage');
        if (stored) {
          this.data.boardUsageCount = JSON.parse(stored);
        }
      } catch (e) {
        // ignore
      }
    }
    return this.data.boardUsageCount || {};
  }

  /**
   * Sort boards by usage count
   */
  sortBoardsByUsage(boardList: any[]): any[] {
    const usageCount = this.getAllBoardUsageCount();

    return [...boardList].sort((a, b) => {
      const usageA = usageCount[a.name] || 0;
      const usageB = usageCount[b.name] || 0;

      if (usageA !== usageB) {
        return usageB - usageA;
      }

      return 0;
    });
  }

  // ==================== Library/Board validation and fuzzy search ====================

  /**
   * Validate if library exists, fuzzy search if not
   */
  validateLibrary(libraryName: string): { exists: boolean; library: any | null; fuzzyMatch: boolean; originalQuery: string } {
    if (!libraryName) {
      return { exists: false, library: null, fuzzyMatch: false, originalQuery: libraryName };
    }

    const queryLower = libraryName.toLowerCase().trim();

    // 1. Exact match by name
    const exactMatch = this.libraryList.find(lib =>
      lib.name?.toLowerCase() === queryLower
    );
    if (exactMatch) {
      return { exists: true, library: exactMatch, fuzzyMatch: false, originalQuery: libraryName };
    }

    // 2. Exact match by nickname
    const nicknameMatch = this.libraryList.find(lib =>
      lib.nickname?.toLowerCase() === queryLower
    );
    if (nicknameMatch) {
      return { exists: true, library: nicknameMatch, fuzzyMatch: false, originalQuery: libraryName };
    }

    // 3. Fuzzy match - calculate similarity and find best match
    const candidates = this.libraryList.map(lib => {
      const nameScore = this.calculateSimilarity(queryLower, lib.name?.toLowerCase() || '');
      const nicknameScore = this.calculateSimilarity(queryLower, lib.nickname?.toLowerCase() || '');

      let keywordScore = 0;
      if (lib.keywords && Array.isArray(lib.keywords)) {
        const queryKeywords = this.extractKeywords(queryLower);

        for (const queryKw of queryKeywords) {
          for (const libKw of lib.keywords) {
            const libKwLower = libKw.toLowerCase();
            if (libKwLower === queryKw) {
              keywordScore += 0.8;
            }
            else if (libKwLower.includes(queryKw) || queryKw.includes(libKwLower)) {
              keywordScore += 0.4;
            }
          }
        }
      }

      let descriptionScore = 0;
      if (lib.description) {
        const descLower = lib.description.toLowerCase();
        const queryKeywords = this.extractKeywords(queryLower);
        for (const queryKw of queryKeywords) {
          if (descLower.includes(queryKw)) {
            descriptionScore += 0.3;
          }
        }
      }

      return {
        library: lib,
        score: Math.max(nameScore, nicknameScore) + keywordScore + descriptionScore
      };
    }).filter(c => c.score > 0.3)
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0) {
      return {
        exists: true,
        library: candidates[0].library,
        fuzzyMatch: true,
        originalQuery: libraryName
      };
    }

    return { exists: false, library: null, fuzzyMatch: false, originalQuery: libraryName };
  }

  /**
   * Validate if board exists, fuzzy search if not
   */
  validateBoard(boardName: string): { exists: boolean; board: any | null; fuzzyMatch: boolean; originalQuery: string } {
    if (!boardName) {
      return { exists: false, board: null, fuzzyMatch: false, originalQuery: boardName };
    }

    const queryLower = boardName.toLowerCase().trim();

    // 1. Exact match by name
    const exactMatch = this.boardList.find(board =>
      board.name?.toLowerCase() === queryLower
    );
    if (exactMatch) {
      return { exists: true, board: exactMatch, fuzzyMatch: false, originalQuery: boardName };
    }

    // 2. Exact match by nickname/displayName
    const nicknameMatch = this.boardList.find(board =>
      board.nickname?.toLowerCase() === queryLower ||
      board.displayName?.toLowerCase() === queryLower
    );
    if (nicknameMatch) {
      return { exists: true, board: nicknameMatch, fuzzyMatch: false, originalQuery: boardName };
    }

    // 3. Fuzzy match
    const candidates = this.boardList.map(board => {
      const nameScore = this.calculateSimilarity(queryLower, board.name?.toLowerCase() || '');
      const nicknameScore = this.calculateSimilarity(queryLower, board.nickname?.toLowerCase() || '');
      const displayNameScore = this.calculateSimilarity(queryLower, board.displayName?.toLowerCase() || '');

      let descriptionScore = 0;
      if (board.description) {
        const descLower = board.description.toLowerCase();
        const queryKeywords = this.extractKeywords(queryLower);
        for (const queryKw of queryKeywords) {
          if (descLower.includes(queryKw)) {
            descriptionScore += 0.3;
          }
        }
      }

      return {
        board: board,
        score: Math.max(nameScore, nicknameScore, displayNameScore) + descriptionScore
      };
    }).filter(c => c.score > 0.3)
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0) {
      return {
        exists: true,
        board: candidates[0].board,
        fuzzyMatch: true,
        originalQuery: boardName
      };
    }

    return { exists: false, board: null, fuzzyMatch: false, originalQuery: boardName };
  }

  /**
   * Extract keywords from query string
   */
  private extractKeywords(query: string): string[] {
    if (!query) return [];

    let cleaned = query
      .replace(/@aily-project\//gi, '')
      .replace(/^lib-/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const keywords = cleaned.split(/[-_\s\/]+/)
      .filter(kw => kw.length >= 2)
      .map(kw => kw.toLowerCase());

    return [...new Set(keywords)];
  }

  /**
   * Calculate string similarity (Dice coefficient + containment)
   */
  private calculateSimilarity(str1: string, str2: string): number {
    if (!str1 || !str2) return 0;
    if (str1 === str2) return 1;

    if (str1.includes(str2) || str2.includes(str1)) {
      const shorter = str1.length < str2.length ? str1 : str2;
      const longer = str1.length < str2.length ? str2 : str1;
      return shorter.length / longer.length * 0.8 + 0.2;
    }

    const bigrams1 = this.getBigrams(str1);
    const bigrams2 = this.getBigrams(str2);

    let intersection = 0;
    for (const bigram of bigrams1) {
      if (bigrams2.has(bigram)) {
        intersection++;
      }
    }

    return (2 * intersection) / (bigrams1.size + bigrams2.size);
  }

  /**
   * Get bigrams set for a string
   */
  private getBigrams(str: string): Set<string> {
    const bigrams = new Set<string>();
    for (let i = 0; i < str.length - 1; i++) {
      bigrams.add(str.substring(i, i + 2));
    }
    return bigrams;
  }
}

interface AppConfig {
  /** Language setting */
  lang: string;

  /** UI theme */
  theme: string;

  /** Font setting */
  font: string;

  /** System type */
  platform: string;

  /** Default project data path */
  appdata_path: {
    win32: string;
    darwin: string;
    linux: string;
  }

  /** Default project path */
  project_path: string;

  /** Current selected region */
  region: string;

  /** Region configuration */
  regions: {
    [key: string]: {
      name: string;
      api_server: string;
      tool_web: string;
      npm_registry: string;
      resource: string;
      updater: string;
    }
  };

  /** Compile options */
  compile: {
    verbose: boolean;
    warnings: string;
  };

  /** Upload options */
  upload: {
    verbose: boolean;
    warnings: string;
  };

  devmode: {
    enabled: boolean;
    autoSave: boolean;
  };

  blockly: {
    renderer: string;
  }

  /** Serial monitor quick send list */
  quickSendList?: Array<{ name: string, type: "signal" | "text" | "hex", data: string }>;

  /** Recently opened projects */
  recentlyProjects?: Array<{ name: string, path: string }>;

  /** Current selected language */
  selectedLanguage?: string;

  /** Skipped update versions */
  skippedVersions?: string[];

  /** Board usage count */
  boardUsageCount?: Record<string, number>;

  /** AI chat mode */
  aiChatMode?: 'agent' | 'ask';

  /** Serial monitor config */
  serialMonitor?: {
    port?: string;
    baudRate?: string;
    dataBits?: string;
    stopBits?: string;
    parity?: string;
    flowControl?: string;
  };
}
