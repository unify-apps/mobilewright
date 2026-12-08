// UnifyApps fork: publishes the packages under @unifyapps, since the upstream names belong to mobile-next.
// usage: npm ci --ignore-scripts && npm run build && node utils/publish-unifyapps.mjs [--dry-run]
// The repo keeps upstream's names so syncing with upstream stays a plain merge. Only the packed copy is
// renamed, and each dependency on a sibling becomes an npm alias, so installed folders keep upstream's
// names (node_modules/@mobilewright/core) and every import in the code still resolves.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dryRun = process.argv.includes('--dry-run');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// folder in packages/ -> published name, in dependency order
const PUBLISHED = {
  protocol: '@unifyapps/mobilewright-protocol',
  'mobilewright-core': '@unifyapps/mobilewright-core',
  inspector: '@unifyapps/mobilewright-inspector',
  'driver-mobilecli': '@unifyapps/mobilewright-driver-mobilecli',
  'driver-mobilenext': '@unifyapps/mobilewright-driver-mobilenext',
  mobilewright: '@unifyapps/mobilewright',
  test: '@unifyapps/mobilewright-test',
};

const upstreamNameByFolder = Object.fromEntries(
  Object.keys(PUBLISHED).map(folder => [
    folder,
    JSON.parse(readFileSync(join(root, 'packages', folder, 'package.json'), 'utf8')).name,
  ]),
);
const aliasByUpstreamName = Object.fromEntries(
  Object.entries(PUBLISHED).map(([folder, name]) => [upstreamNameByFolder[folder], `npm:${name}@${version}`]),
);

function rewriteDependencies(dependencies) {
  if (!dependencies) return dependencies;
  return Object.fromEntries(
    Object.entries(dependencies).map(([name, range]) => [name, aliasByUpstreamName[name] ?? range]),
  );
}

function run(args, cwd) {
  return execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

// upstream's publish workflow ships the root README with these two
const WITH_ROOT_README = new Set(['mobilewright', 'test']);

const workDir = mkdtempSync(join(tmpdir(), 'mobilewright-publish-'));
try {
  for (const [folder, name] of Object.entries(PUBLISHED)) {
    const packed = JSON.parse(
      run(['pack', '--json', '--ignore-scripts', '--workspace', `packages/${folder}`, '--pack-destination', workDir], root),
    );
    const packageDir = join(workDir, folder);
    execFileSync('mkdir', ['-p', packageDir]);
    execFileSync('tar', ['-xzf', join(workDir, packed[0].filename), '-C', packageDir, '--strip-components=1']);

    const manifestPath = join(packageDir, 'package.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.name = name;
    manifest.dependencies = rewriteDependencies(manifest.dependencies);
    manifest.peerDependencies = rewriteDependencies(manifest.peerDependencies);
    manifest.repository = { type: 'git', url: 'git+https://github.com/unify-apps/mobilewright.git', directory: `packages/${folder}` };
    manifest.homepage = 'https://github.com/unify-apps/mobilewright/blob/ua-main/FORK.md';
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    if (WITH_ROOT_README.has(folder)) copyFileSync(join(root, 'README.md'), join(packageDir, 'README.md'));

    console.log(`${dryRun ? 'dry run' : 'publishing'}: ${name}@${version} (packages/${folder})`);
    // a prerelease version needs an explicit tag; ours is the only line we publish
    const publishArgs = ['publish', '--access', 'public', '--tag', 'latest', '--ignore-scripts'];
    // the terminal's own stdio, so npm can ask for a one-time code or a browser login
    execFileSync('npm', dryRun ? [...publishArgs, '--dry-run'] : publishArgs, { cwd: packageDir, stdio: 'inherit' });
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
