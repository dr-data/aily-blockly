import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { version } from '../../../package.json';

@Injectable({
  providedIn: 'root',
})
export class UpdateService {

  currentVersion = version;

  updateProgress = new BehaviorSubject<number>(0);

  updateStatus = new BehaviorSubject<string>('');

  dialogAction = new Subject();

  constructor() { }

  init() {
    // Auto-update is not applicable in web mode.
    // Web deployments are updated by deploying new versions to the server.
  }

  checkForUpdates() {
    // no-op in web mode
  }

  downloadUpdate() {
    // no-op in web mode
  }

  cancelDownload() {
    // no-op in web mode
  }

  quitAndInstall() {
    // no-op in web mode
  }

  skipVersion(_version: string) {
    // no-op in web mode
  }

  clearSkipVersions() {
    // no-op in web mode
  }
}