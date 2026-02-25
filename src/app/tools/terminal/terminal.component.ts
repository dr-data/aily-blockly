import { Component, ElementRef, ViewChild } from '@angular/core';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { ClipboardAddon } from '@xterm/addon-clipboard';
import { UiService } from '../../services/ui.service';
import { WsTerminalService } from '../../services/ws-terminal.service';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-terminal',
  imports: [CommonModule],
  templateUrl: './terminal.component.html',
  styleUrl: './terminal.component.scss',
})
export class TerminalComponent {
  @ViewChild('terminal') terminalEl: ElementRef;

  terminal;
  fitAddon;
  clipboardAddon;

  private wsSessionId: string | null = null;
  private wsOutputSub: Subscription | null = null;

  constructor(
    private uiService: UiService,
    private wsTerminalService: WsTerminalService,
  ) { }

  close() {
    this.uiService.closeTool('terminal');
  }

  clear() {
    this.terminal.write('\x1bc');
  }

  async ngAfterViewInit() {
    this.terminal = new Terminal({
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: 14,
      scrollback: 1000,
      cursorBlink: true,
      convertEol: true,
    });
    this.terminal.open(this.terminalEl.nativeElement);

    await this.cloudPtyInit();

    this.fitContainer();
    this.listenRightClick();

    this.terminal.onData(input => {
      if (this.wsSessionId) {
        this.wsTerminalService.write(this.wsSessionId, input);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.wsSessionId) {
      this.wsOutputSub?.unsubscribe();
      this.wsTerminalService.close(this.wsSessionId);
      this.wsSessionId = null;
    }
    this.terminalEl.nativeElement.removeEventListener('contextmenu', this.contextMenuListener);
    this.resizeObserver?.disconnect();
    this.terminal.dispose();
  }

  // 用于监听容器大小变化，改变terminal大小
  resizeObserver;
  resizeTimeout;
  fitContainer() {
    this.fitAddon = new FitAddon();
    this.terminal.loadAddon(this.fitAddon);
    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeTimeout) {
        clearTimeout(this.resizeTimeout);
      }
      this.resizeTimeout = setTimeout(() => {
        this.fitAddon.fit();
        const dimensions = this.fitAddon.proposeDimensions();
        if (dimensions && dimensions.cols && dimensions.rows) {
          if (this.wsSessionId) {
            this.wsTerminalService.resize(this.wsSessionId, dimensions.cols, dimensions.rows);
          }
        }
      }, 100);
    });
    this.resizeObserver.observe(this.terminalEl.nativeElement);
  }

  // 监听右键点击, 粘贴文本
  contextMenuListener;
  listenRightClick() {
    this.clipboardAddon = new ClipboardAddon();
    this.terminal.loadAddon(this.clipboardAddon);
    this.contextMenuListener = (event) => {
      event.preventDefault();
      navigator.clipboard.readText().then(text => {
        if (text && this.wsSessionId) {
          this.wsTerminalService.write(this.wsSessionId, text);
        }
      }).catch(err => {
        console.error('Failed to read clipboard:', err);
      });
    };
    this.terminalEl.nativeElement.addEventListener('contextmenu', this.contextMenuListener);

    // 添加复制功能
    this.terminal.attachCustomKeyEventHandler((event: KeyboardEvent) => {
      if (event.type === 'keydown' && event.ctrlKey && event.key === 'c') {
        if (this.terminal.hasSelection()) {
          this.clipboardAddon.copy();
          return false;
        }
      }
      if (event.type === 'keydown' && event.ctrlKey && event.key === 'v') {
        navigator.clipboard.readText().then(text => {
          if (text && this.wsSessionId) {
            this.wsTerminalService.write(this.wsSessionId, text);
          }
        });
        return false;
      }
      return true;
    });
  }

  async cloudPtyInit() {
    try {
      const session = await this.wsTerminalService.create(120, 200);
      this.wsSessionId = session.sessionId;
      this.wsOutputSub = this.wsTerminalService.onOutput(session.sessionId).subscribe((data) => {
        this.terminal.write(data);
      });
    } catch (err) {
      this.terminal.writeln('Failed to connect to remote terminal: ' + (err?.message || err));
    }
  }
}
