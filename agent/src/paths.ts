import path from 'node:path';

/**
 * En Windows el binario del SDK reporta rutas estilo MSYS (/c/Users/...); si no
 * se normalizan, path.resolve las ancla a C:\c\Users\... y path.relative devuelve
 * una ruta con muchos '..'. Convertimos /<drive>/... → <DRIVE>:\... primero.
 */
export function normalizeAbs(p: string): string {
  const m = /^\/([a-zA-Z])\/(.*)$/.exec(p);
  if (m) return `${m[1].toUpperCase()}:\\${m[2].replace(/\//g, '\\')}`;
  return p;
}

/**
 * Ruta relativa a projectDir, legible (separadores `/`). Si tras normalizar cae
 * fuera de projectDir, devuelve la ruta normalizada tal cual en vez de una
 * cadena de '..' ilegible.
 */
export function toProjectRelative(projectDir: string, filePath: string): string {
  const normalized = normalizeAbs(filePath);
  const rel = path.relative(projectDir, path.resolve(projectDir, normalized));
  const usable = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : normalized;
  return usable.replace(/\\/g, '/');
}
