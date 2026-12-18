import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { environment } from '../../../../environments/environment';
import { parseSheetId, SheetConnection } from './sheet-connection';

const OTHER = '1AbC_def-GHIjklMNOpqrSTUvwxYZ0123456789abcdE';

/** A fresh instance, as after a page load. */
function connection(): SheetConnection {
  TestBed.resetTestingModule();
  return TestBed.inject(SheetConnection);
}

describe('parseSheetId', () => {
  it('reads links and bare ids, and refuses anything else', () => {
    expect(parseSheetId(` https://docs.google.com/spreadsheets/d/${OTHER}/edit?gid=0#gid=0 `)).toBe(
      OTHER,
    );
    expect(parseSheetId(`https://docs.google.com/spreadsheets/u/1/d/${OTHER}/edit`)).toBe(OTHER);
    expect(parseSheetId(OTHER)).toBe(OTHER);
    expect(parseSheetId('https://docs.google.com/document/d/' + OTHER)).toBeNull();
    expect(parseSheetId('')).toBeNull();
  });
});

describe('SheetConnection', () => {
  afterEach(() => localStorage.clear());

  it('uses the default sheet when nothing was connected on this device', () => {
    expect(connection().id).toBe(environment.spreadsheetId);
  });

  it('remembers another sheet, and forgets it when going back to the default', () => {
    connection().save(OTHER);
    expect(connection().id).toBe(OTHER);
    connection().save(environment.spreadsheetId);
    expect(connection().id).toBe(environment.spreadsheetId);
    expect(localStorage.getItem('mt.sheet-id')).toBeNull();
  });
});
