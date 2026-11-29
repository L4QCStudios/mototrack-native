const fs = require('node:fs');
const path = require('node:path');

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

/** Decode once, reject traversal, and check the real file (including symlinks). */
function staticFile(root, requested) {
  let decoded;
  try { decoded = decodeURIComponent(requested); } catch { return { status: 400 }; }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').some(p => p === '..' || p === '.'))
    return { status: 403 };
  const candidate = path.resolve(root, '.' + (decoded.startsWith('/') ? decoded : '/' + decoded));
  if (!inside(path.resolve(root), candidate)) return { status: 403 };
  try {
    const realRoot = fs.realpathSync(root), realFile = fs.realpathSync(candidate);
    if (!inside(realRoot, realFile)) return { status: 403 };
    return fs.statSync(realFile).isFile() ? { status: 200, file: realFile } : { status: 404 };
  } catch { return { status: 404 }; }
}

module.exports = { staticFile };
