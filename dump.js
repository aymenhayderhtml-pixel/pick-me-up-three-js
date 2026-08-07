import fs from 'fs';
import path from 'path';

const outFile = 'full-source-dump.txt';

// Clear the file if it exists
fs.writeFileSync(outFile, '', 'utf8');

const skipDirs = ['node_modules', 'dist', '.git', '.vscode', '.idea'];
const skipExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp3', '.wav', '.ogg', '.glb', '.gltf', '.fbx', '.hdr', '.lock', '.zip', '.exe', '.pdf'];

function walk(dir) {
    let files;
    try {
        files = fs.readdirSync(dir);
    } catch (e) {
        return;
    }

    for (const file of files) {
        const fullPath = path.join(dir, file);

        try {
            const stat = fs.statSync(fullPath);

            if (stat.isDirectory()) {
                if (!skipDirs.includes(file)) {
                    walk(fullPath);
                }
            } else {
                const ext = path.extname(file).toLowerCase();

                // Skip binaries, lockfiles, and the dump file itself
                if (!skipExts.includes(ext) && file !== 'package-lock.json' && file !== outFile && file !== 'dump.js') {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    const relativePath = path.relative('.', fullPath).replace(/\\/g, '/');

                    fs.appendFileSync(outFile, `\n----------------------------------------\nFILE: ${relativePath}\n----------------------------------------\n${content}\n`, 'utf8');
                }
            }
        } catch (e) {
            // Ignore unreadable files
        }
    }
}

console.log('Scanning files...');
walk('.');
console.log('Done! Created full-source-dump.txt');