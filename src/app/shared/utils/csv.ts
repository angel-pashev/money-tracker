function escape(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
}

export function downloadFile(
  filename: string,
  content: string,
  type = 'text/csv;charset=utf-8',
): void {
  // BOM so Excel opens UTF-8 (accents, €) correctly.
  const url = URL.createObjectURL(new Blob(['﻿', content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
}
