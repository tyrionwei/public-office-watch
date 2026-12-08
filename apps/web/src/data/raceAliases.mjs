// Exact reviewed seed aliases only. Regional races are never merged by fuzzy title.
const raceAliases = new Map([
  ['1c6564c7-cef2-49ce-8594-e54014cb6084', '41bdb8ee-0dc9-4d01-a081-bef1d164630b'],
  ['50eaec58-4a8b-48b8-9f9e-83137e41c067', 'd1e169bc-fd46-4869-8f8d-3ef3360ae2f0'],
]);

export function canonicalRaceId(id) {
  return raceAliases.get(id) ?? id;
}
