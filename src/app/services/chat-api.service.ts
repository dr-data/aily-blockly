import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject } from 'rxjs';
import { API } from '../configs/api.config';
import { AuthService } from './auth.service';

/**
 * Chat message role types matching the backend ChatMessage interface.
 */
export type ChatMessageRole = 'system' | 'user' | 'assistant';

/**
 * A single chat message in a conversation.
 */
export interface ChatApiMessage {
  role: ChatMessageRole;
  content: string;
}

/**
 * Project context sent alongside a chat request to give the AI
 * awareness of the user's current project.
 */
export interface ChatProjectContext {
  boardName?: string;
  files?: { path: string; content: string }[];
}

/**
 * Request payload for the backend chat endpoints.
 * Matches the backend ChatRequest interface.
 */
export interface ChatApiRequest {
  messages: ChatApiMessage[];
  projectContext?: ChatProjectContext;
  model?: string;
  stream?: boolean;
}

/**
 * Response from the non-streaming /api/chat endpoint.
 */
export interface ChatApiResponse {
  message: ChatApiMessage;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/**
 * Angular service that wraps the NestJS backend Chat API endpoints:
 *   - POST /api/chat          (non-streaming completion)
 *   - POST /api/chat/stream   (SSE streaming completion)
 *
 * Uses fetch() + ReadableStream for the streaming endpoint since we
 * need to POST a JSON body (EventSource only supports GET).
 *
 * The auth interceptor automatically injects JWT tokens for requests
 * made via HttpClient. For the streaming fetch() call, we manually
 * read the token from AuthService.
 */
@Injectable({
  providedIn: 'root',
})
export class ChatApiService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  /** Tracks the current conversation ID for multi-turn conversations. */
  private _conversationId: string | null = null;

  /** Conversation message history for multi-turn context. */
  private _history: ChatApiMessage[] = [];

  // ---------------------------------------------------------------------------
  // Public accessors
  // ---------------------------------------------------------------------------

  get conversationId(): string | null {
    return this._conversationId;
  }

  /** Start a new conversation (clears history and generates a new ID). */
  newConversation(): void {
    this._conversationId = this.generateId();
    this._history = [];
  }

  /** Clear conversation state without generating a new ID. */
  clearConversation(): void {
    this._conversationId = null;
    this._history = [];
  }

  // ---------------------------------------------------------------------------
  // Non-streaming chat
  // ---------------------------------------------------------------------------

  /**
   * Send a message to the backend and receive a complete response.
   *
   * @param userMessage  The user's message text.
   * @param context      Optional project context (board, files).
   * @param model        Optional model override.
   * @returns Observable that emits the full ChatApiResponse.
   */
  chat(
    userMessage: string,
    context?: ChatProjectContext,
    model?: string,
  ): Observable<ChatApiResponse> {
    const userMsg: ChatApiMessage = { role: 'user', content: userMessage };
    this._history.push(userMsg);

    const body: ChatApiRequest = {
      messages: [...this._history],
      projectContext: context,
      model,
      stream: false,
    };

    return new Observable<ChatApiResponse>((observer) => {
      this.http.post<ChatApiResponse>(API.chatComplete, body).subscribe({
        next: (res) => {
          // Append assistant reply to history for multi-turn context
          if (res.message) {
            this._history.push(res.message);
          }
          observer.next(res);
          observer.complete();
        },
        error: (err) => observer.error(err),
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Streaming chat (SSE via fetch + ReadableStream)
  // ---------------------------------------------------------------------------

  /**
   * Send a message to the streaming endpoint and receive tokens as they arrive.
   *
   * Returns an Observable<string> that emits individual content tokens from
   * the SSE stream. The stream completes when the backend closes the
   * connection or sends `[DONE]`.
   *
   * Uses the native fetch() API instead of HttpClient because Angular's
   * HttpClient does not support streaming response bodies.
   *
   * @param userMessage  The user's message text.
   * @param context      Optional project context (board, files).
   * @param model        Optional model override.
   * @returns Observable<string> emitting content tokens.
   */
  chatStream(
    userMessage: string,
    context?: ChatProjectContext,
    model?: string,
  ): Observable<string> {
    const userMsg: ChatApiMessage = { role: 'user', content: userMessage };
    this._history.push(userMsg);

    const body: ChatApiRequest = {
      messages: [...this._history],
      projectContext: context,
      model,
      stream: true,
    };

    const subject = new Subject<string>();
    let fullResponse = '';

    this.doStreamFetch(body, subject, fullResponse);

    return subject.asObservable();
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /**
   * Performs the actual fetch call for streaming and pipes SSE data
   * into the provided Subject.
   */
  private async doStreamFetch(
    body: ChatApiRequest,
    subject: Subject<string>,
    fullResponse: string,
  ): Promise<void> {
    try {
      const token = await this.authService.getToken2();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(API.chatStream, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const errorText = await response.text();
        subject.error(
          new Error(`Chat stream error: ${response.status} - ${errorText}`),
        );
        return;
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // The backend streams raw SSE data in the OpenRouter/OpenAI format:
          //   data: {"choices":[{"delta":{"content":"token"}}]}
          //   data: [DONE]
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            // Handle SSE "data:" prefix
            if (trimmed.startsWith('data: ')) {
              const payload = trimmed.slice(6);

              if (payload === '[DONE]') {
                // Stream finished
                this._history.push({
                  role: 'assistant',
                  content: fullResponse,
                });
                subject.complete();
                return;
              }

              try {
                const parsed = JSON.parse(payload);
                const content =
                  parsed?.choices?.[0]?.delta?.content ||
                  parsed?.content ||
                  '';
                if (content) {
                  fullResponse += content;
                  subject.next(content);
                }
              } catch {
                // Some lines may not be valid JSON; skip them
              }
            } else {
              // The backend may also stream raw JSON lines (not SSE format)
              try {
                const parsed = JSON.parse(trimmed);
                const content =
                  parsed?.choices?.[0]?.delta?.content ||
                  parsed?.content ||
                  '';
                if (content) {
                  fullResponse += content;
                  subject.next(content);
                }
              } catch {
                // Skip unparseable lines
              }
            }
          }
        }

        // Process remaining buffer
        if (buffer.trim()) {
          const trimmed = buffer.trim();
          const payload = trimmed.startsWith('data: ')
            ? trimmed.slice(6)
            : trimmed;
          if (payload !== '[DONE]') {
            try {
              const parsed = JSON.parse(payload);
              const content =
                parsed?.choices?.[0]?.delta?.content ||
                parsed?.content ||
                '';
              if (content) {
                fullResponse += content;
                subject.next(content);
              }
            } catch {
              // Skip
            }
          }
        }

        // Append full response to history
        if (fullResponse) {
          this._history.push({
            role: 'assistant',
            content: fullResponse,
          });
        }

        subject.complete();
      } catch (err) {
        subject.error(err);
      } finally {
        reader.releaseLock();
      }
    } catch (err) {
      subject.error(err);
    }
  }

  /** Generate a simple unique conversation ID. */
  private generateId(): string {
    return `conv_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }
}
