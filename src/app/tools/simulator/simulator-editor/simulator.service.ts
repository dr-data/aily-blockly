import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { getSimulatorConfig, SimulatorBoardConfig } from '../configs/simulator-board-map';

export type SimulatorState = 'idle' | 'loading' | 'running' | 'error' | 'unsupported';

export interface PinState {
  pin: string;
  value: boolean;
}

export interface ComponentConfig {
  id: string;
  type: string;
  pins: Record<string, string>;
}

@Injectable({
  providedIn: 'root',
})
export class SimulatorService {
  /** Pin state changes (retained for backwards compatibility). */
  pinStateChange = new Subject<PinState>();

  /** Current board configuration resolved from the board name. */
  private boardConfigSubject = new BehaviorSubject<SimulatorBoardConfig | null>(null);
  boardConfig$ = this.boardConfigSubject.asObservable();

  /** Lifecycle state of the simulator. */
  private stateSubject = new BehaviorSubject<SimulatorState>('idle');
  state$ = this.stateSubject.asObservable();

  /** The resolved embed URL ready for use in an iframe. */
  private embedUrlSubject = new BehaviorSubject<string | null>(null);
  embedUrl$ = this.embedUrlSubject.asObservable();

  /** The last error message, if any. */
  private errorSubject = new BehaviorSubject<string | null>(null);
  error$ = this.errorSubject.asObservable();

  constructor() {}

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Resolve the simulator embed URL for a given board.
   * Returns `null` when the board is not supported.
   */
  getEmbedUrl(boardName: string): string | null {
    const config = getSimulatorConfig(boardName);
    this.boardConfigSubject.next(config);

    if (config.type === 'none') {
      this.stateSubject.next('unsupported');
      this.embedUrlSubject.next(null);
      return null;
    }

    const url = config.embedUrl ?? null;
    this.embedUrlSubject.next(url);
    this.stateSubject.next(url ? 'loading' : 'unsupported');
    return url;
  }

  /**
   * Whether the given board has a simulator available.
   */
  isSupported(boardName: string): boolean {
    return getSimulatorConfig(boardName).type !== 'none';
  }

  /**
   * Returns the simulator type for a board ('wokwi' | 'makecode' | 'none').
   */
  getSimulatorType(boardName: string): 'wokwi' | 'makecode' | 'none' {
    return getSimulatorConfig(boardName).type;
  }

  /**
   * Notify the service that the iframe finished loading.
   */
  markLoaded(): void {
    this.stateSubject.next('running');
    this.errorSubject.next(null);
  }

  /**
   * Record an error state with a message.
   */
  markError(message: string): void {
    this.stateSubject.next('error');
    this.errorSubject.next(message);
  }

  /**
   * Reset the simulator to idle state.
   */
  reset(): void {
    this.stateSubject.next('idle');
    this.embedUrlSubject.next(null);
    this.boardConfigSubject.next(null);
    this.errorSubject.next(null);
  }
}
