const REFERENCE_ID_LENGTH = 8;

interface DatedReference {
  prefix: string;
  date: Date;
  id: string;
}

export function formatDatedReference({ prefix, date, id }: DatedReference): string {
  const datestamp = date.toISOString().slice(0, 10).replaceAll('-', '');

  return `${prefix}-${datestamp}-${id.slice(0, REFERENCE_ID_LENGTH)}`;
}
