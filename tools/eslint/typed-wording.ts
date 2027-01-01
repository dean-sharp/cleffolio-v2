import type { Rule } from 'eslint';

/** What names a part of the screen that holds words: the last word of `repeatLabel` or `aria-label`. */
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
      ?.toLowerCase() ?? '',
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
  left?: Parts;
  right?: Parts;
  operator?: string;
  consequent?: Parts;
  alternate?: Parts;
  expression?: Parts;
  quasis?: { value: { cooked: string } }[];
}

/** The texts that an expression can turn out to be, as far as they are typed in it. */
function textsIn(node: Parts | null | undefined): { node: Parts; text: string }[] {
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' ? [{ node, text: node.value }] : [];
    case 'TemplateLiteral':
      return [{ node, text: node.quasis?.map(({ value }) => value.cooked).join('') ?? '' }];
    case 'ConditionalExpression':
      return [...textsIn(node.consequent), ...textsIn(node.alternate)];
    case 'BinaryExpression':
      return node.operator === '+' ? [...textsIn(node.left), ...textsIn(node.right)] : [];
    case 'LogicalExpression':
      return [...textsIn(node.left), ...textsIn(node.right)];
    case 'AssignmentPattern':
      return textsIn(node.right);
    case 'JSXExpressionContainer':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      return textsIn(node.expression);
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
    const report = (node: Parts) => {
      if (reported.has(node)) return;
      reported.add(node);
      context.report({ node: node as unknown as Rule.Node, messageId: 'typed' });
    };
    const refuseWords = (value: Parts | undefined) => {
      for (const { node, text } of textsIn(value)) if (/\p{L}/u.test(text)) report(node);
    };
    const refuseSentence = (node: Parts) => {
      if (textsIn(node).some(({ text }) => sentence.test(text)) && !isInError(node)) report(node);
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
      Literal: (node) => {
        refuseSentence(node as unknown as Parts);
      },
      TemplateLiteral: (node) => {
        refuseSentence(node as unknown as Parts);
      },
    };
  },
};
