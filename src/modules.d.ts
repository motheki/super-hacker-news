/** The public, content-hashed URL of a file served as-is. */
declare module "*?url" {
  const url: string;
  export default url;
}

declare module "virtual:browser-files" {
  const files: Readonly<Record<string, string | Uint8Array<ArrayBuffer>>> | null;
  export default files;
}
