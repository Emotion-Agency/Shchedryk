const DIRECTIVE = /^\s*(eslint|@ts-|\/\s*<reference|#__PURE__|@vite-ignore)/

const isFollowing = (comment, previous) =>
  comment.loc.start.line === previous?.loc.end.line + 1

export default {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      tooLong:
        'A comment is one line at most, and only for something critical. Let names and structure explain the code.',
    },
  },
  create(context) {
    return {
      Program() {
        const { sourceCode } = context
        const inTemplate = sourceCode.ast.templateBody?.comments ?? []
        const comments = [...inTemplate, ...sourceCode.getAllComments()]
          .filter(comment => !DIRECTIVE.test(comment.value))
          .sort((a, b) => a.loc.start.line - b.loc.start.line)

        comments.forEach((comment, index) => {
          const isMultiline = comment.loc.start.line !== comment.loc.end.line
          if (isMultiline || isFollowing(comment, comments[index - 1])) {
            context.report({ loc: comment.loc, messageId: 'tooLong' })
          }
        })
      },
    }
  },
}
