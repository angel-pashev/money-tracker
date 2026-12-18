import { inject, Injectable, signal } from '@angular/core';
import { APP_CONFIG } from '../../config/app-config';

const STORAGE_KEY = 'mt.sheet-id';

/**
 * Which spreadsheet this device uses: the one from the environment, unless another one
 * was connected here. Google still decides who may open it.
 */
@Injectable({ providedIn: 'root' })
export class SheetConnection {
  private readonly defaultId = inject(APP_CONFIG).spreadsheetId;

  readonly id = localStorage.getItem(STORAGE_KEY) ?? this.defaultId;
  /** The spreadsheet's name, known after the first read. */
  readonly title = signal<string | null>(null);

  /** Remembers the sheet. Reload the page afterwards, so nothing of the old one stays loaded. */
  save(id: string): void {
    if (id === this.defaultId) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, id);
  }
}

export function sheetUrl(id: string): string {
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

/** The id from a pasted link (`…/spreadsheets/d/<id>/edit…`) or a bare id; null if neither. */
export function parseSheetId(input: string): string | null {
  const value = input.trim();
  const link = /\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})/.exec(value);
  if (link) return link[1];
  return /^[\w-]{20,}$/.test(value) ? value : null;
}
