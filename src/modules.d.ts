/** Processed stylesheet text, for inlining into the document. */
declare module "*.css?inline" {
  const css: string;
  export default css;
}

/** The public, content-hashed URL of a file served as-is. */
declare module "*?url" {
  const url: string;
  export default url;
}

declare module "*.js?raw" {
  const source: string;
  export default source;
}
