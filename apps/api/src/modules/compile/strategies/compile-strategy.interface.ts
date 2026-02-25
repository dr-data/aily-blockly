export interface CompileResult {
  success: boolean;
  output: string;
  binaryPath?: string;
}

export interface CompileStrategy {
  /** Identifier for this strategy (e.g. 'arduino', 'esp32', 'microbit') */
  readonly boardType: string;

  /** Board names this strategy can handle */
  readonly supportedBoards: string[];

  /**
   * Execute the compilation for the given board.
   * @param workDir   Temporary working directory containing project files
   * @param files     List of project file metadata (filePath, etc.)
   * @param boardName Specific board name requested by the user
   * @param boardFqbn Optional fully-qualified board name override
   * @returns Compilation result with stdout/stderr and optional binary path
   */
  compile(
    workDir: string,
    files: Array<{ filePath: string }>,
    boardName: string,
    boardFqbn?: string,
  ): Promise<CompileResult>;

  /** Return the default FQBN for a given board name */
  getDefaultFqbn(boardName: string): string;

  /** Locate the compiled binary in the output directory, or return null */
  findBinaryFile(outputDir: string): string | null;
}
