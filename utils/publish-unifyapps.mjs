// UnifyApps fork: publishes the packages, either to npm under @unifyapps (the upstream names belong to
// mobile-next) or as tarballs on a GitHub release of unify-apps/mobilewright, which needs no npm account.
// usage: npm ci --ignore-scripts && npm run build && node utils/publish-unifyapps.mjs [--github-release] [--dry-run]
// The repo keeps upstream's names so syncing with upstream stays a plain merge. Only the packed copy changes:
// each dependency on a sibling becomes an npm alias (npm) or the sibling's release URL (GitHub release),
// so installed folders keep upstream's names (node_modules/@mobilewright/core) and every import resolves.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dryRun = process.argv.includes('--dry-run');
const githubRelease = process.argv.includes('--github-release');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const REPO = 'unify-apps/mobilewright';
// never a v* tag: upstream's publish.yml would publish the @mobilewright names
const releaseTag = `ua-v${version}`;

// folder in packages/ -> npm name, in dependency order
const PUBLISHED = {
  protocol: '@unifyapps/mobilewright-protocol',
  'mobilewright-core': '@unifyapps/mobilewright-core',
  inspector: '@unifyapps/mobilewright-inspector',
  'driver-mobilecli': '@unifyapps/mobilewright-driver-mobilecli',
  'driver-mobilenext': '@unifyapps/mobilewright-driver-mobilenext',
  mobilewright: '@unifyapps/mobilewright',
  test: '@unifyapps/mobilewright-test',
};
// upstream's publish workflow ships the root README with these two
const WITH_ROOT_README = new Set(['mobilewright', 'test']);

function releaseAssetUrl(folder) {
  return `https://github.com/${REPO}/releases/download/${releaseTag}/${folder}.tgz`;
}

const siblingSpecByUpstreamName = Object.fromEntries(
  Object.entries(PUBLISHED).map(([folder, npmName]) => [
    JSON.parse(readFileSync(join(root, 'packages', folder, 'package.json'), 'utf8')).name,
    githubRelease ? releaseAssetUrl(folder) : `npm:${npmName}@${version}`,
  ]),
);

function rewriteDependencies(dependencies) {
  if (!dependencies) return dependencies;
  return Object.fromEntries(
    Object.entries(dependencies).map(([name, range]) => [name, siblingSpecByUpstreamName[name] ?? range]),
  );
}

/** packs packages/<folder>, unpacks it into workDir/<folder> and rewrites its manifest for publishing */
function packForPublish(folder, workDir) {
  const packed = JSON.parse(
    execFileSync(
      'npm',
      ['pack', '--json', '--ignore-scripts', '--workspace', `packages/${folder}`, '--pack-destination', workDir],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    ),
  );
  const packageDir = join(workDir, folder);
  mkdirSync(packageDir);
  execFileSync('tar', ['-xzf', join(workDir, packed[0].filename), '-C', packageDir, '--strip-components=1']);
  rmSync(join(workDir, packed[0].filename));

  const manifestPath = join(packageDir, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!githubRelease) manifest.name = PUBLISHED[folder];
  manifest.dependencies = rewriteDependencies(manifest.dependencies);
  manifest.peerDependencies = rewriteDependencies(manifest.peerDependencies);
  manifest.repository = { type: 'git', url: `git+https://github.com/${REPO}.git`, directory: `packages/${folder}` };
  manifest.homepage = `https://github.com/${REPO}/blob/ua-main/FORK.md`;
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  if (WITH_ROOT_README.has(folder)) copyFileSync(join(root, 'README.md'), join(packageDir, 'README.md'));
  return packageDir;
}

function publishToNpm(packageDir) {
  // a prerelease version needs an explicit tag; ours is the only line we publish
  const publishArgs = ['publish', '--access', 'public', '--tag', 'latest', '--ignore-scripts'];
  // the terminal's own stdio, so npm can ask for a one-time code or a browser login
  execFileSync('npm', dryRun ? [...publishArgs, '--dry-run'] : publishArgs, { cwd: packageDir, stdio: 'inherit' });
}

const workDir = mkdtempSync(join(tmpdir(), 'mobilewright-publish-'));
try {
  const assets = [];
  for (const folder of Object.keys(PUBLISHED)) {
    const packageDir = packForPublish(folder, workDir);
    if (githubRelease) {
      const asset = join(workDir, `${folder}.tgz`);
      // npm expects the tarball's top folder to be package/
      execFileSync('tar', ['-czf', asset, '-s', `,^${folder},package,`, folder], { cwd: workDir });
      assets.push(asset);
      console.log(`packed ${folder}.tgz for ${releaseAssetUrl(folder)}`);
    } else {
      console.log(`${dryRun ? 'dry run' : 'publishing'}: ${PUBLISHED[folder]}@${version} (packages/${folder})`);
      publishToNpm(packageDir);
    }
  }
  if (githubRelease && !dryRun) {
    const notes = `Packages of ${version} for npm install from a URL, e.g. "mobilewright": "${releaseAssetUrl('mobilewright')}". They keep upstream's names and depend on each other by these URLs. See FORK.md.`;
    execFileSync(
      'gh',
      ['release', 'create', releaseTag, ...assets, '--repo', REPO, '--target', 'ua-main', '--title', releaseTag, '--notes', notes],
      { stdio: 'inherit' },
    );
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
