export function resolveAssetUrl(relativePath: string): string {
  const cleaned = relativePath.replace(/^\/+/, "");
  return new URL(cleaned, document.baseURI).href;
}