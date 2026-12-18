export type Operator = ';' | '&&';

export class ParseError extends Error {}

export interface Segment {
  argv: string[];
  op: Operator;
}

export function parse(input: string): Segment[] {
  const segments: Segment[] = [];
  let argv: string[] = [];
  let current = '';
  let hasToken = false;
  let quote: '"' | "'" | null = null;
  let op: Operator = ';';

  const pushToken = () => {
    if (hasToken) argv.push(current);
    current = '';
    hasToken = false;
  };
  const pushSegment = (nextOp: Operator) => {
    pushToken();
    if (argv.length) segments.push({ argv, op });
    argv = [];
    op = nextOp;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && i + 1 < input.length) current += input[++i];
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (ch === '\\' && i + 1 < input.length) {
      current += input[++i];
      hasToken = true;
    } else if (ch === ' ' || ch === '\t') {
      pushToken();
    } else if (ch === ';') {
      pushSegment(';');
    } else if (ch === '&' && input[i + 1] === '&') {
      pushSegment('&&');
      i++;
    } else if (ch === '>' && !current.includes('<')) {
      throw new ParseError('Read-only file system: output redirection is disabled');
    } else {
      current += ch;
      hasToken = true;
    }
  }
  pushSegment(';');
  return segments;
}
