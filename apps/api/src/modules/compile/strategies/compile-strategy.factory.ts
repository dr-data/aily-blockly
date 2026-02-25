import { Injectable, Logger } from '@nestjs/common';
import { CompileStrategy } from './compile-strategy.interface';
import { ArduinoCompileStrategy } from './arduino-compile.strategy';
import { Esp32CompileStrategy } from './esp32-compile.strategy';
import { MicrobitCompileStrategy } from './microbit-compile.strategy';

@Injectable()
export class CompileStrategyFactory {
  private readonly logger = new Logger(CompileStrategyFactory.name);
  private readonly strategies: CompileStrategy[];

  constructor(
    private readonly arduinoStrategy: ArduinoCompileStrategy,
    private readonly esp32Strategy: Esp32CompileStrategy,
    private readonly microbitStrategy: MicrobitCompileStrategy,
  ) {
    this.strategies = [arduinoStrategy, esp32Strategy, microbitStrategy];
  }

  /**
   * Resolve the appropriate compile strategy for a given board name.
   * Falls back to the Arduino strategy if no specific match is found.
   */
  getStrategy(boardName: string): CompileStrategy {
    const lower = boardName.toLowerCase();

    for (const strategy of this.strategies) {
      if (strategy.supportedBoards.some((b) => lower.includes(b) || b.includes(lower))) {
        this.logger.debug(
          `Resolved strategy "${strategy.boardType}" for board "${boardName}"`,
        );
        return strategy;
      }
    }

    this.logger.warn(
      `No specific strategy found for board "${boardName}", falling back to Arduino`,
    );
    return this.arduinoStrategy;
  }

  /**
   * Determine the queue name for a given board name.
   * This routes compile jobs to board-specific BullMQ queues.
   */
  getQueueName(boardName: string): string {
    const lower = boardName.toLowerCase();

    if (lower.includes('esp32')) return 'compile-esp32';
    if (lower.includes('microbit')) return 'compile-microbit';

    return 'compile-arduino';
  }

  /**
   * Return all registered strategies.
   */
  getAllStrategies(): CompileStrategy[] {
    return [...this.strategies];
  }
}
