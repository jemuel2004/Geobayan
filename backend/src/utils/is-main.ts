import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** True when the module with this import.meta.url is the process entry point. */
export function isMainModule(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return pathToFileURL(path.resolve(entry)).href === metaUrl;
}
