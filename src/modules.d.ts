/** Imported images resolve to their public, content-hashed URL. */
declare module "*.png" {
  const url: string;
  export default url;
}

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
