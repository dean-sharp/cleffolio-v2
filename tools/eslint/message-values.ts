import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Rule } from 'eslint';
import type { CallExpression, Node } from 'estree';
import { type Program, type Type, TypeFlags, type Node as TypedNode } from 'typescript';
import { mainLanguage, messagesFolder, readGaps } from '../messages/messages.ts';

/** What typescript-eslint adds to a file that it has types for. */
interface TypeServices {
  program?: Program | null;
  esTreeNodeToTSNodeMap: { get(node: Node): TypedNode };
}

const eachOf = (type: Type) => (type.isUnion() ? type.types : [type]);

/**
 * Checks that a message is given every value it has a gap for. TypeScript knows the names of the
 * messages, but sees no more of a JSON file's text than that it is text.
 */
export const messageValues: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      missing: 'The message “{{name}}” needs a value for {{values}}.',
      unknown: 'There is no message “{{name}}” in en-GB.json.',
      unreadable:
        'Nothing can check the values of this message. Give `t` one name, or a choice between names.',
      trans:
        'Nothing checks the values of <Trans> yet. Add that to tools/eslint/message-values.ts first.',
    },
  },
  create(context) {
    const services = context.sourceCode.parserServices as unknown as TypeServices;
    const checker = services.program?.getTypeChecker();
    if (!checker) return {};
    const messages = readGaps(
      readFileSync(path.join(messagesFolder, `${mainLanguage}.json`), 'utf8'),
    );
    const typeOf = (node: Node) =>
      checker.getTypeAtLocation(services.esTreeNodeToTSNodeMap.get(node));

    /** The names of the values that are sure to be there. */
    const given = (values: Node): string[] => {
      const [first = [], ...others] = eachOf(typeOf(values)).map((type) =>
        type
          .getProperties()
          .filter((property) => {
            const type = checker.getTypeOfSymbol(property);
            return eachOf(type).every(({ flags }) => !(flags & TypeFlags.Undefined));
          })
          .map(({ name }) => name),
      );
      return first.filter((name) => others.every((names) => names.includes(name)));
    };

    return {
      CallExpression(node: CallExpression) {
        const [name, values] = node.arguments;
        // Whatever `t` is called where it is used, its type has this.
        if (!name || !typeOf(node.callee).getProperty('$TFunctionBrand')) return;
        const has = values ? given(values) : [];
        for (const type of eachOf(typeOf(name))) {
          if (!type.isStringLiteral()) {
            context.report({ node: name, messageId: 'unreadable' });
            return;
          }
          const needs = messages.get(type.value);
          const missing = [...(needs ?? [])].filter((value) => !has.includes(value));
          if (!needs) {
            context.report({ node: name, messageId: 'unknown', data: { name: type.value } });
          } else if (missing.length > 0) {
            const data = { name: type.value, values: missing.join(' and ') };
            context.report({ node, messageId: 'missing', data });
          }
        }
      },
      'JSXOpeningElement[name.name="Trans"]'(node: Node) {
        context.report({ node, messageId: 'trans' });
      },
    };
  },
};
