const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const worker = fs.readFileSync('sw.js', 'utf8');
const build = worker.match(/^const BUILD=['"]([\w.-]+)['"];/m)?.[1];
assert.ok(build, 'Missing service-worker build identifier');
const manifest = worker.match(/^const FILES=(\{[\s\S]*?^\});/m)?.[1];
assert.ok(manifest, 'Missing service-worker asset hash manifest');
const files = JSON.parse(manifest);
const trackedScripts = execFileSync('git', ['ls-files', 'js'], { encoding: 'utf8' })
    .trim().split('\n').filter(file => file.endsWith('.js'));
const appManifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
const required = [
    'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg',
    ...appManifest.icons.map(icon => icon.src.replace(/^\.\//, '')),
    ...trackedScripts
].sort();
assert.deepEqual(Object.keys(files).sort(), [...new Set(required)], 'Release asset coverage changed');
for (const [file, expected] of Object.entries(files)) {
    assert.match(expected, /^[a-f0-9]{64}$/);
    const bytes = /\.(js|css|html|webmanifest|svg)$/.test(file)
        ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
        : fs.readFileSync(file);
    assert.equal(hash(bytes), expected, 'Release asset mismatch: ' + file);
}
const app = fs.readFileSync('js/rice-first/app.js', 'utf8');
assert.equal(app.match(/^const releaseVersion=['"]([\w.-]+)['"];/m)?.[1], build);
execFileSync(process.execPath, ['--check', 'sw.js'], { stdio: 'inherit' });
const result = {
    sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    build,
    workerSha256: hash(fs.readFileSync('sw.js')),
    assetSha256: files
};
const out = process.env.RICE_EVIDENCE_DIR;
if (out) {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'release-integrity.json'), JSON.stringify(result, null, 2) + '\n');
}
console.log('PASS release integrity', result.sourceSha, build, required.length + ' assets', result.workerSha256);
