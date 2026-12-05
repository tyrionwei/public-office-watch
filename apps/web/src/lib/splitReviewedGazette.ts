export type GazetteExcerpt = {
  kind: 'section' | 'preface' | 'note';
  start: number;
  text: string;
};

/** Retain all source text, but use only the reviewed ranges as policy sections. */
export function splitReviewedGazette(
  body: string,
  spans: readonly (readonly [number, number])[],
): GazetteExcerpt[] | null {
  if (!spans.length) return null;

  const parts: GazetteExcerpt[] = [];
  let cursor = 0;
  for (const [start, end] of spans) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < cursor || end <= start || end > body.length) {
      return null;
    }
    if (cursor < start) {
      parts.push({ kind: cursor === 0 ? 'preface' : 'note', start: cursor, text: body.slice(cursor, start) });
    }
    parts.push({ kind: 'section', start, text: body.slice(start, end) });
    cursor = end;
  }
  if (cursor < body.length) {
    parts.push({ kind: 'note', start: cursor, text: body.slice(cursor) });
  }
  return parts;
}
