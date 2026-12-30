declare module "hyphen/*/index.js" {
  const hyphenator: { hyphenateSync(text: string): string };
  export default hyphenator;
}
