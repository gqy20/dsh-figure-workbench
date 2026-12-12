import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';

export function executable(name: string) {
  const file = process.platform === 'win32' ? name + '.exe' : name;
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const dir = entry.replace(/^"|"$/g, '');
    if (!isAbsolute(dir)) continue;
    const path = join(dir, file);
    try {
      accessSync(path, constants.X_OK);
      const stat = statSync(path);
      if (stat.isFile() && stat.size > 0) return path;
    } catch {
      /* Unavailable PATH entries are normal in desktop apps. */
    }
  }
}
export function capabilities() {
  const uv = !!executable('uv');
  return {
    uv,
    full: uv && process.platform === 'win32',
    stats: uv,
  };
}
