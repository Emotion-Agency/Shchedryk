const TURNS_OFF = /^\s*eslint-disable/
const EXPLAINED = /\s--\s+\S/

const outOfItsOwnReach = ({ start }) => ({ line: start.line, column: -1 })

export default {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      unexplained:
        'Fix what lint found. If lint is wrong here, say why: eslint-disable-next-line rule -- reason.',
    },
  },
  create(context) {
    return {
      Program() {
        const { sourceCode } = context
        const inTemplate = sourceCode.ast.templateBody?.comments ?? []
        for (const { value, loc } of [
          ...inTemplate,
          ...sourceCode.getAllComments(),
        ]) {
          if (TURNS_OFF.test(value) && !EXPLAINED.test(value)) {
            context.report({
              loc: outOfItsOwnReach(loc),
              messageId: 'unexplained',
            })
          }
        }
      },
    }
  },
}
