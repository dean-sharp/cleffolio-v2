import path from 'node:path';
import type { Rule } from 'eslint';
import type { Expression } from 'estree';

const repoRoot = path.resolve(import.meta.dirname, '../..');

/** The "Where code goes" table in CLAUDE.md. Change that first, then this. */
const allowedInternal: Record<string, readonly string[]> = {
  'packages/contracts': [],
  'packages/db': ['@cleffolio/contracts'],
  'packages/api-client': ['@cleffolio/contracts'],
  'packages/score-viewer': ['@cleffolio/contracts'],
  'apps/api': ['@cleffolio/contracts', '@cleffolio/db'],
  'apps/web': ['@cleffolio/contracts', '@cleffolio/api-client', '@cleffolio/score-viewer'],
};

/** Libraries that CLAUDE.md keeps in one place, and the workspaces that may use them. */
const restrictedLibraries: Record<string, readonly string[]> = {
  'drizzle-orm': ['packages/db'],
  'drizzle-kit': ['packages/db'],
  // The restriction is for the browser, so the API may use them to render on the server.
  verovio: ['packages/score-viewer', 'apps/api'],
  '@coderline/alphatab': ['packages/score-viewer', 'apps/api'],
};

/** `apps/web` for a file inside it, or undefined for a file outside every workspace. */
function workspaceOf(file: string): string | undefined {
  const [group, name, ...rest] = path.relative(repoRoot, file).split(path.sep);
  const inWorkspace = (group === 'apps' || group === 'packages') && name && rest.length > 0;
  return inWorkspace ? `${group}/${name}` : undefined;
}

/** `@scope/name` or `name`, without any subpath. */
function packageNameOf(specifier: string): string {
  return specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');
}

function staticText(node: Expression): string | undefined {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

export const importBoundaries: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      internal: '{{workspace}} may not import {{target}}. See "Where code goes" in CLAUDE.md.',
      relative:
        '{{workspace}} may not import files outside itself. Import another package by its name.',
      library: '{{target}} may only be used in {{places}}. See "Where code goes" in CLAUDE.md.',
      unlisted:
        '{{workspace}} has no import rules. Add it to CLAUDE.md and tools/eslint/import-boundaries.ts.',
    },
  },
  create(context) {
    const workspace = workspaceOf(context.filename);
    if (!workspace) return {};

    const allowed = allowedInternal[workspace];
    if (!allowed) {
      return {
        Program(node) {
          context.report({ node, messageId: 'unlisted', data: { workspace } });
        },
      };
    }

    const check = (source: Expression | null | undefined): void => {
      const specifier = source && staticText(source);
      if (!source || !specifier) return;

      if (specifier.startsWith('.')) {
        const target = path.resolve(path.dirname(context.filename), specifier);
        // The workspace folder itself has no file part, so compare with a child of it.
        if (workspaceOf(path.join(target, 'index')) !== workspace) {
          context.report({ node: source, messageId: 'relative', data: { workspace } });
        }
        return;
      }

      const target = packageNameOf(specifier);
      if (target.startsWith('@cleffolio/') && !allowed.includes(target)) {
        context.report({ node: source, messageId: 'internal', data: { workspace, target } });
      }
      const places = restrictedLibraries[target];
      if (places && !places.includes(workspace)) {
        context.report({
          node: source,
          messageId: 'library',
          data: { target, places: places.join(' and ') },
        });
      }
    };

    return {
      ImportDeclaration: (node) => {
        check(node.source);
      },
      ExportNamedDeclaration: (node) => {
        check(node.source);
      },
      ExportAllDeclaration: (node) => {
        check(node.source);
      },
      ImportExpression: (node) => {
        check(node.source);
      },
      // `import('…').X` in a type. ESLint's own types don't cover TypeScript syntax.
      TSImportType: (node: { source: Expression }) => {
        check(node.source);
      },
    };
  },
};
