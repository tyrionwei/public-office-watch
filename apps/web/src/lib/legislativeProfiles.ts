export const legislativeProfileBase = import.meta.env.BASE_URL + 'legislative-profiles/v1/';
let manifest: Promise<Set<string>> | undefined;

export function readLegislativeProfileIds() {
  if (!manifest) {
    manifest = fetch(legislativeProfileBase + 'index.json', { cache: 'no-cache' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Legislative profile index unavailable');
        const value: unknown = await response.json();
        if (!Array.isArray(value) || !value.every((id: unknown) => typeof id === 'string')) {
          throw new Error('Invalid legislative profile index');
        }
        return new Set<string>(value);
      })
      .catch((error: unknown) => {
        manifest = undefined;
        throw error;
      });
  }
  return manifest;
}
