const REFERENCE_ID_LENGTH = 8;

export function formatDatedReference(prefix: string, date: Date, id: string): string {
  const datestamp = date.toISOString().slice(0, 10).replaceAll('-', '');
  return `${prefix}-${datestamp}-${id.slice(0, REFERENCE_ID_LENGTH)}`;
}
