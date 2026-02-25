import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  projectContext?: {
    boardName?: string;
    files?: { path: string; content: string }[];
  };
  model?: string;
  stream?: boolean;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly apiUrl = 'https://openrouter.ai/api/v1/chat/completions';

  constructor(private config: ConfigService) {}

  private get apiKey(): string {
    return this.config.get<string>('OPENROUTER_API_KEY', '');
  }

  private get defaultModel(): string {
    return this.config.get<string>('CHAT_MODEL', 'x-ai/grok-4-fast');
  }

  /**
   * Build system prompt with project context
   */
  private buildSystemPrompt(context?: ChatRequest['projectContext']): string {
    let prompt = `You are an AI coding assistant for Aily Blockly, a web-based hardware programming IDE. You help users write Arduino/ESP32/micro:bit code using both visual blocks (Blockly) and text code (C++/Arduino).

Key responsibilities:
- Help write and debug Arduino C++ code
- Explain hardware concepts (GPIO, I2C, SPI, UART, PWM)
- Suggest library usage and wiring diagrams
- Help with Blockly block creation and code generation
- Be concise and provide code examples`;

    if (context?.boardName) {
      prompt += `\n\nCurrent board: ${context.boardName}`;
    }
    if (context?.files && context.files.length > 0) {
      prompt += `\n\nProject files:`;
      for (const file of context.files.slice(0, 5)) {
        prompt += `\n--- ${file.path} ---\n${file.content.slice(0, 2000)}`;
      }
    }

    return prompt;
  }

  /**
   * Check whether the AI chat feature is configured.
   */
  get isConfigured(): boolean {
    return !!this.apiKey;
  }

  /**
   * Non-streaming chat completion
   */
  async chat(request: ChatRequest): Promise<{ message: ChatMessage; usage?: any }> {
    if (!this.apiKey) {
      this.logger.warn('OPENROUTER_API_KEY is not set – returning fallback message');
      return {
        message: {
          role: 'assistant',
          content:
            'AI chat is not configured. Please set OPENROUTER_API_KEY in environment variables.',
        },
      };
    }

    const systemMessage: ChatMessage = {
      role: 'system',
      content: this.buildSystemPrompt(request.projectContext),
    };

    const response = await fetch(this.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
        'HTTP-Referer': 'https://aily.pro',
        'X-Title': 'Aily Blockly IDE',
      },
      body: JSON.stringify({
        model: request.model || this.defaultModel,
        messages: [systemMessage, ...request.messages],
        stream: false,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      this.logger.error(`OpenRouter API error: ${response.status} ${error}`);
      throw new Error(`AI service error: ${response.status}`);
    }

    const data = await response.json();
    return {
      message: data.choices[0].message,
      usage: data.usage,
    };
  }

  /**
   * Streaming chat completion -- returns a ReadableStream.
   * When the API key is not configured, returns a stream that emits a single
   * SSE event with a user-friendly message and then closes.
   */
  async chatStream(request: ChatRequest): Promise<ReadableStream<Uint8Array>> {
    if (!this.apiKey) {
      this.logger.warn('OPENROUTER_API_KEY is not set – returning fallback stream');
      const encoder = new TextEncoder();
      const fallbackPayload = JSON.stringify({
        choices: [
          {
            delta: {
              content:
                'AI chat is not configured. Please set OPENROUTER_API_KEY in environment variables.',
            },
            finish_reason: 'stop',
          },
        ],
      });
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(`data: ${fallbackPayload}\n\n`));
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
    }

    const systemMessage: ChatMessage = {
      role: 'system',
      content: this.buildSystemPrompt(request.projectContext),
    };

    const response = await fetch(this.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
        'HTTP-Referer': 'https://aily.pro',
        'X-Title': 'Aily Blockly IDE',
      },
      body: JSON.stringify({
        model: request.model || this.defaultModel,
        messages: [systemMessage, ...request.messages],
        stream: true,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      this.logger.error(`OpenRouter API stream error: ${response.status} ${error}`);
      throw new Error(`AI service error: ${response.status} - ${error}`);
    }

    return response.body!;
  }
}
