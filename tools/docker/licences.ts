import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '../..');

/** Texts for packages that come without one, or that contain someone else's work. See its README. */
const addedTexts = path.join(repoRoot, 'docker/licences');

export interface Package {
  name: string;
  version: string;
  licence: string;
  folder: string;
}

/** What `pnpm licenses list --json` prints: packages by licence, with a path for each version. */
type PnpmLicences = Record<string, { name: string; versions: string[]; paths: string[] }[]>;

export function readPackages(json: string): Package[] {
  return Object.entries(JSON.parse(json) as PnpmLicences)
    .flatMap(([licence, packages]) =>
      packages.flatMap(({ name, paths }) =>
        paths.map((folder) => {
          // Not from `versions`, because nothing says that its order is the same as that of `paths`.
          const file = readFileSync(path.join(folder, 'package.json'), 'utf8');
          const { version } = JSON.parse(file) as { version: string };
          return { name, version, licence, folder };
        }),
      ),
    )
    .sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'en'));
}

const titleOf = ({ name, version }: Package) => `${name}@${version}`;

/** Such as `LICENSE`, `license.md`, and `dist/font/Bravura-OFL.txt`, but not `Bravura-OFL-FAQ.txt`. */
const licenceFile = /(^|-)(licen[cs]e|copying|notice|ofl)(\.(md|txt))?$/i;

function textsIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && licenceFile.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => !path.relative(folder, file).split(path.sep).includes('node_modules'))
    .sort()
    .map((file) => readFileSync(file, 'utf8').trim());
}

const hasOwnText = (folder: string) => readdirSync(folder).some((file) => licenceFile.test(file));

/** One text with the licence of every package. Throws if a package has none. */
export function collectLicences(packages: Package[], addedFolder = addedTexts): string {
  const unused = new Set(readdirSync(addedFolder).filter((file) => file.endsWith('.txt')));
  const missing: string[] = [];

  const sections = packages.map((item) => {
    const title = titleOf(item);
    const texts = textsIn(item.folder);
    const added = `${title.replace('/', '__')}.txt`;
    if (unused.delete(added)) {
      texts.push(readFileSync(path.join(addedFolder, added), 'utf8').trim());
    } else if (!hasOwnText(item.folder)) {
      // A text deeper inside can be for something else, such as a font.
      missing.push(title);
    }
    return [`${'='.repeat(80)}\n${title}\nLicence: ${item.licence}\n${'='.repeat(80)}`, ...texts];
  });

  if (missing.length > 0) {
    throw new Error(
      `No licence text in ${missing.join(', ')}. Add it to docker/licences, as its README explains.`,
    );
  }
  if (unused.size > 0) {
    // Most likely the package was updated, and its licence may have changed with it.
    throw new Error(
      `docker/licences has ${[...unused].join(', ')}, but the app doesn't use that version.`,
    );
  }
  return `${sections.flat().join('\n\n')}\n`;
}

if (import.meta.main) {
  const [output] = process.argv.slice(2);
  if (!output) throw new Error('Say which file to write');
  // The web app's packages are inside its built files, so their licences can't be beside them.
  const filters = ['--filter', '@cleffolio/api...', '--filter', '@cleffolio/web...'];
  const json = execFileSync('pnpm', ['licenses', 'list', '--prod', '--json', ...filters], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  writeFileSync(output, collectLicences(readPackages(json)));
}
