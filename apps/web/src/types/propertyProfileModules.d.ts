declare module 'virtual:pow-property-profiles' {
  export type PropertyProfileShard = {
    entries: import('./propertyDisclosure').PropertyRecord[];
    summaries: import('./propertyDisclosure').PropertySummary[];
  };
  export function loadPropertyProfile(personId: string): Promise<PropertyProfileShard> | undefined;
}
