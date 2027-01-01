import type { Rule, Scope } from 'eslint';

/**
 * What names a part of the screen that holds words: the last word of `repeatLabel`, `aria-label` or
 * `labels`.
 */
const wordingNames = new Set([
  'alt',
  'caption',
  'description',
  'detail',
  'error',
  'heading',
  'hint',
  'intro',
  'label',
  'legend',
  'message',
  'placeholder',
  'roledescription',
  'text',
  'title',
  'tooltip',
  'valuetext',
]);

const isWordingName = (name: string) =>
  wordingNames.has(
    name
      .split(/-|(?=[A-Z])/)
      .at(-1)
      ?.toLowerCase()
      .replace(/s$/, '') ?? '',
  );

/** Two words or more, the first with a capital letter. Nothing that is only for code looks like it. */
const sentence = /^\p{Lu}[\p{L}’']*[,:;.]? \p{L}/u;

/** As much as is needed of each kind of node. ESLint's own types don't cover JSX or TypeScript. */
interface Parts {
  type?: string;
  parent?: Parts | null;
  name?: string | Parts;
  value?: unknown;
  key?: Parts;
  property?: Parts;
  callee?: Parts;
  object?: Parts;
  elements?: (Parts | null)[];
  init?: Parts | null;
  id?: Parts;
  left?: Parts;
  right?: Parts;
  operator?: string;
  consequent?: Parts;
  alternate?: Parts;
  expression?: Parts;
  quasis?: { value: { cooked: string } }[];
}

interface Text {
  node: Parts;
  text: string;
}

/**
 * The texts that an expression can turn out to be, as far as they are typed in this file. `find` gives
 * what a variable was made with.
 */
function textsIn(node: Parts | null | undefined, find: (name: Parts) => Parts | undefined): Text[] {
  const textsOf = (part: Parts | null | undefined) => textsIn(part, find);
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' ? [{ node, text: node.value }] : [];
    case 'TemplateLiteral':
      return [{ node, text: node.quasis?.map(({ value }) => value.cooked).join('') ?? '' }];
    case 'Identifier':
      return textsOf(find(node));
    case 'ArrayExpression':
      return node.elements?.flatMap(textsOf) ?? [];
    case 'CallExpression':
      // A list that is drawn. What starts with a small letter can be an address or a code.
      return nameOf(node.callee?.property) === 'map'
        ? textsOf(node.callee?.object).filter(({ text }) => /^\p{Lu}/u.test(text))
        : [];
    case 'ConditionalExpression':
      return [...textsOf(node.consequent), ...textsOf(node.alternate)];
    case 'BinaryExpression':
      return node.operator === '+' ? [...textsOf(node.left), ...textsOf(node.right)] : [];
    case 'LogicalExpression':
      return [...textsOf(node.left), ...textsOf(node.right)];
    case 'AssignmentPattern':
      return textsOf(node.right);
    case 'JSXExpressionContainer':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      return textsOf(node.expression);
    default:
      return [];
  }
}

/** `aria-label` in JSX, `title` or `'title'` in an object. */
function nameOf(node: Parts | undefined): string {
  if (node?.type === 'Literal') return String(node.value);
  return typeof node?.name === 'string' ? node.name : '';
}

/** Errors that are thrown are for developers. */
const isInError = (node: Parts): boolean =>
  node.parent?.type === 'NewExpression' && nameOf(node.parent.callee).endsWith('Error');

export const typedWording: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      typed:
        'Put this wording in apps/web/src/messages/en-GB.json, and use its name. See "Wording" in docs/development.md.',
    },
  },
  create(context) {
    const reported = new Set<Parts>();
    const textsFrom = (start: Parts | undefined) => {
      // Each variable once, because one can be made from itself.
      const seen = new Set<unknown>();
      return textsIn(start, (name) => {
        let scope: Scope.Scope | null = context.sourceCode.getScope(name as unknown as Rule.Node);
        while (scope && !scope.set.has(nameOf(name))) scope = scope.upper;
        const variable = scope?.set.get(nameOf(name));
        if (!variable || seen.has(variable)) return undefined;
        seen.add(variable);
        const made = variable.defs[0]?.node as Parts | undefined;
        // Not `const { label } = …`, where the variable is only a part of what is on the right.
        return made?.type === 'VariableDeclarator' && made.id?.type === 'Identifier'
          ? (made.init ?? undefined)
          : undefined;
      });
    };
    const report = (node: Parts) => {
      if (reported.has(node)) return;
      reported.add(node);
      context.report({ node: node as unknown as Rule.Node, messageId: 'typed' });
    };
    const refuseWords = (value: Parts | undefined) => {
      for (const { node, text } of textsFrom(value)) if (/\p{L}/u.test(text)) report(node);
    };
    const refuseSentence = (node: Parts) => {
      if (textsFrom(node).some(({ text }) => sentence.test(text)) && !isInError(node)) report(node);
    };

    return {
      JSXText(node: Parts) {
        if (/\p{L}/u.test(String(node.value))) report(node);
      },
      ':matches(JSXElement, JSXFragment) > JSXExpressionContainer': refuseWords,
      JSXAttribute(node: Parts) {
        const { name, value } = node;
        if (typeof name === 'object' && isWordingName(nameOf(name))) {
          refuseWords(value as Parts | undefined);
        }
      },
      Property(property) {
        const node = property as unknown as Parts;
        if (isWordingName(nameOf(node.key))) refuseWords(node.value as Parts);
      },
      AssignmentExpression(assignment) {
        const node = assignment as unknown as Parts;
        if (isWordingName(nameOf(node.left?.property ?? node.left))) refuseWords(node.right);
      },
      VariableDeclarator(declarator) {
        const { id, init } = declarator as unknown as Parts;
        if (isWordingName(nameOf(id))) refuseWords(init ?? undefined);
      },
      Literal: (node) => {
        refuseSentence(node as unknown as Parts);
      },
      TemplateLiteral: (node) => {
        refuseSentence(node as unknown as Parts);
      },
    };
  },
};
