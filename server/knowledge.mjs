import fs from 'node:fs';
import path from 'node:path';

/** Membaca seluruh file markdown knowledge nyata dari folder `knowledge/`. */
export function readKnowledgeDocs(rootDir) {
  const dir = path.join(rootDir, 'knowledge');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => {
      const fullPath = path.join(dir, file);
      const content = fs.readFileSync(fullPath, 'utf8');
      const stat = fs.statSync(fullPath);
      const appKeyMatch = content.match(/\*\*App Key\*\*:\s*`([^`]+)`/i);
      const appKey = appKeyMatch?.[1] ?? file.replace(/\.md$/i, '');
      const titleLine = content.split(/\r?\n/).find((l) => l.startsWith('# '));
      return {
        appKey,
        file: `knowledge/${file}`,
        title: titleLine ? titleLine.replace(/^#\s+/, '').trim() : file,
        content,
        updatedAt: stat.mtime.toISOString(),
      };
    });
}
