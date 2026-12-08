import { Injectable, signal } from '@angular/core';
import { APP_VERSION } from './changelog';

const SEEN_KEY = 'mt.seen-version';

/** Shows the changelog once per new version (per device), and on demand from Settings. */
@Injectable({ providedIn: 'root' })
export class WhatsNew {
  readonly isOpen = signal(false);

  showIfNew(): void {
    if (localStorage.getItem(SEEN_KEY) !== APP_VERSION) this.isOpen.set(true);
  }

  show(): void {
    this.isOpen.set(true);
  }

  close(): void {
    localStorage.setItem(SEEN_KEY, APP_VERSION);
    this.isOpen.set(false);
  }
}
