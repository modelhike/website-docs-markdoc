const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escapeHtml(value) {
  return value.replace(/[&<>"]/g, (character) => HTML_ESCAPES[character]);
}

function span(className, value) {
  return `<span class="${className}">${escapeHtml(value)}</span>`;
}

function wrap(value, className) {
  if (!value) return '';
  return className ? span(className, value) : escapeHtml(value);
}

function tokenize(source, pattern, render, plainClass) {
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let output = '';
  let last = 0;
  let match;
  while ((match = regex.exec(source)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex++;
      continue;
    }
    if (match.index > last) output += wrap(source.slice(last, match.index), plainClass);
    output += render(match);
    last = match.index + match[0].length;
  }
  if (last < source.length) output += wrap(source.slice(last), plainClass);
  return output;
}

const MH_ASTERISM = /^\s*(?:\*\s*){3,}$/;
const MH_MODULE_HEADER = /^\s*={3,}.*={3,}\s*$/;
const MH_SEPARATOR = /^\s*(?:[=\-~?/+;>*]{3,}|\/[#;=\-~?+>*]{3,}\/)\s*$/;
const MH_HEADER_TOKENS = /(#[\w-]+(?:\([^)]*\))?)|(\/\/.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
const MH_INLINE = /(?<comment>\/\/.*$)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<tag>#[\w-]+(?:\([^)]*\))?)|(?<directive>@\s*[\w-]+::)|(?<flow>\\__|-->|->|\[\*\])|(?<invariant>\{[^{}]*\})|(?<role>\[[a-z][\w-]*\])|(?<keyword>\b(?:rule|constraint|state|reject|when|then|otherwise|if|else|true|false)\b)|(?<type>\b(?:void|[A-Z][A-Za-z0-9_]*(?:@[A-Za-z_][\w]*(?:,[A-Za-z_][\w]*)*)?)\b)|(?<prefix>^|[^\w])(?<reference>@[A-Za-z_][\w-]*)|(?<number>\b\d+(?:\.\d+)?\b)|(?<descriptionPrefix>^|\s)(?<description>--(?!>).*$)/g;
const MH_FIELD = /^(\s*)(\*\*|\*|-|\+|~|\.|=)(\s+)(.*)$/;

function renderModelInline(match) {
  const groups = match.groups;
  if (groups.comment !== undefined) return span('mh-cmt', groups.comment);
  if (groups.string !== undefined) return span('c-str', groups.string);
  if (groups.tag !== undefined) return span('mh-tag', groups.tag);
  if (groups.directive !== undefined) return span('c-key', groups.directive);
  if (groups.flow !== undefined) return span(groups.flow === '[*]' ? 'mh-kw' : 'mh-rule', groups.flow);
  if (groups.invariant !== undefined) return span('mh-inv', groups.invariant);
  if (groups.role !== undefined) return span('mh-role', groups.role);
  if (groups.keyword !== undefined) return span('c-key', groups.keyword);
  if (groups.type !== undefined) return span('mh-type', groups.type);
  if (groups.reference !== undefined) return escapeHtml(groups.prefix) + span('c-key', groups.reference);
  if (groups.number !== undefined) return span('c-num', groups.number);
  if (groups.description !== undefined) return escapeHtml(groups.descriptionPrefix) + span('mh-cmt', groups.description);
  return escapeHtml(match[0]);
}

function highlightModelHeader(line, plainClass) {
  return tokenize(line, MH_HEADER_TOKENS, (match) => {
    if (match[1] !== undefined) return span('mh-tag', match[1]);
    if (match[2] !== undefined) return span('mh-cmt', match[2]);
    return span('c-str', match[3]);
  }, plainClass);
}

function highlightModelHike(source) {
  const lines = source.split('\n');
  const output = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const next = lines[index + 1];
    if (!line.trim()) {
      output.push('');
      continue;
    }
    if (MH_ASTERISM.test(line)) {
      output.push(span('mh-cmt', line));
      continue;
    }
    if (MH_MODULE_HEADER.test(line)) {
      output.push(line.includes('#') ? highlightModelHeader(line, 'mh-cmt') : span('mh-cmt', line));
      continue;
    }
    if (MH_SEPARATOR.test(line)) {
      output.push(span('mh-cmt', line));
      continue;
    }
    if (/^\s*#(?:\s|$)/.test(line)) {
      output.push(span('mh-cmt', line));
      continue;
    }
    if (next && (MH_SEPARATOR.test(next) || MH_ASTERISM.test(next)) && !MH_FIELD.test(line)) {
      output.push(highlightModelHeader(line, 'mh-name'));
      continue;
    }
    const rule = /^(\s*)(\|)(\s*)(.*)$/.exec(line);
    if (rule) {
      output.push(escapeHtml(rule[1]) + span('mh-rule', rule[2]) + escapeHtml(rule[3]) + tokenize(rule[4], MH_INLINE, renderModelInline));
      continue;
    }
    const field = MH_FIELD.exec(line);
    if (field) {
      const [, indent, marker, gap, rest] = field;
      const colon = rest.indexOf(':');
      if (colon === -1) {
        output.push(escapeHtml(indent) + span('mh-mark', marker) + escapeHtml(gap)
          + (marker === '+' ? highlightModelHeader(rest, 'mh-name') : tokenize(rest, MH_INLINE, renderModelInline)));
      } else {
        const name = rest.slice(0, colon);
        const trimmed = name.trimEnd();
        output.push(escapeHtml(indent) + span('mh-mark', marker) + escapeHtml(gap)
          + (trimmed ? span('mh-key', trimmed) + escapeHtml(name.slice(trimmed.length)) : escapeHtml(name))
          + ':'
          + tokenize(rest.slice(colon + 1), MH_INLINE, renderModelInline));
      }
      continue;
    }
    output.push(tokenize(line, MH_INLINE, renderModelInline));
  }
  return output.join('\n');
}

const SH_PATTERN = /(?<commentPrefix>^|\s)(?<comment>#[^\n]*)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\$'(?:\\.|[^'\\])*')|(?<commandPrefix>^|\$\(|&&|\|\||[|;&])(?<commandIndent>[ \t]*)(?<envPrefix>(?:[A-Za-z_][A-Za-z0-9_]*=[^\s\\]+[ \t]+)*)(?<command>[a-z_./][\w./-]*)(?=[ \t\r\n]|$|[;|&)])|(?<variable>\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|\$[0-9@*#?$!-])|(?<assignName>[A-Za-z_][A-Za-z0-9_]*)(?<assignEq>=)|(?<flagPrefix>^|\s)(?<flag>--?[A-Za-z][\w-]*(?:=\S+)?)|(?<number>(?<![\w.])\d+(?:\.\d+)?(?![\w.]))/gm;

function renderShell(match) {
  const groups = match.groups;
  if (groups.comment !== undefined) return escapeHtml(groups.commentPrefix) + span('c-cmt', groups.comment);
  if (groups.string !== undefined) return span('c-str', groups.string);
  if (groups.command !== undefined) return escapeHtml(groups.commandPrefix) + escapeHtml(groups.commandIndent) + escapeHtml(groups.envPrefix || '') + span('c-key', groups.command);
  if (groups.variable !== undefined) return span('c-var', groups.variable);
  if (groups.assignName !== undefined) return span('c-var', groups.assignName) + escapeHtml(groups.assignEq);
  if (groups.flag !== undefined) return escapeHtml(groups.flagPrefix) + span('c-type', groups.flag);
  if (groups.number !== undefined) return span('c-num', groups.number);
  return escapeHtml(match[0]);
}

function highlightShell(source) {
  return tokenize(source, SH_PATTERN, renderShell);
}

const TS_PATTERN = /(?<blockComment>\/\*[\s\S]*?\*\/)|(?<comment>\/\/[^\n]*)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(?<primitive>\b(?:string|number|boolean|any|unknown|never|object|symbol|bigint)\b)|(?<keyword>\b(?:export|import|from|interface|type|class|extends|implements|const|let|var|function|return|async|await|new|if|else|for|while|of|in|true|false|null|undefined|readonly|public|private|protected|static|enum|namespace|declare|default|as|this|void|switch|case|break|continue|throw|try|catch|finally|typeof|instanceof|keyof|infer|satisfies)\b)|(?<type>\b[A-Z][A-Za-z0-9_]*\b)|(?<number>\b\d+(?:\.\d+)?\b)|(?<operator>=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?)/g;

function renderTypescript(match) {
  const groups = match.groups;
  if (groups.blockComment !== undefined) return span('c-cmt', groups.blockComment);
  if (groups.comment !== undefined) return span('c-cmt', groups.comment);
  if (groups.string !== undefined) return span('c-str', groups.string);
  if (groups.primitive !== undefined) return span('c-type', groups.primitive);
  if (groups.keyword !== undefined) return span('c-key', groups.keyword);
  if (groups.type !== undefined) return span('c-type', groups.type);
  if (groups.number !== undefined) return span('c-num', groups.number);
  if (groups.operator !== undefined) return span('c-op', groups.operator);
  return escapeHtml(match[0]);
}

function highlightTypescript(source) {
  return tokenize(source, TS_PATTERN, renderTypescript);
}

const JAVA_PATTERN = /(?<blockComment>\/\*[\s\S]*?\*\/)|(?<comment>\/\/[^\n]*)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<annotation>@[A-Za-z_][\w.]*)|(?<keyword>\b(?:public|private|protected|static|final|abstract|class|interface|enum|extends|implements|import|package|return|if|else|for|while|new|void|boolean|int|long|double|float|String|true|false|null|this|try|catch|finally|throw|throws|switch|case|break|continue|default)\b)|(?<type>\b[A-Z][A-Za-z0-9_]*\b)|(?<number>\b\d+(?:\.\d+)?\b)/g;

function highlightJava(source) {
  return tokenize(source, JAVA_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.blockComment !== undefined) return span('c-cmt', groups.blockComment);
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.annotation !== undefined) return span('c-key', groups.annotation);
    if (groups.keyword !== undefined) return span('c-key', groups.keyword);
    if (groups.type !== undefined) return span('c-type', groups.type);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const CSS_PATTERN = /(?<comment>\/\*[\s\S]*?\*\/)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>@[a-z-]+)|(?<property>^[ \t]*[a-z-]+(?=\s*:))|(?<number>#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms)?\b)/gm;
function highlightCss(source) {
  return tokenize(source, CSS_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.keyword !== undefined) return span('c-key', groups.keyword);
    if (groups.property !== undefined) return span('mh-key', groups.property);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const HTML_PATTERN = /(?<comment><!--[\s\S]*?-->)|(?<doctype><!DOCTYPE[^>]*>)|(?<tag><\/?[A-Za-z][\w:-]*)|(?<attr>\b[A-Za-z_:][\w:.-]*(?==))|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
function highlightHtml(source) {
  return tokenize(source, HTML_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.doctype !== undefined) return span('c-key', groups.doctype);
    if (groups.tag !== undefined) return span('c-key', groups.tag);
    if (groups.attr !== undefined) return span('mh-key', groups.attr);
    if (groups.string !== undefined) return span('c-str', groups.string);
    return escapeHtml(match[0]);
  });
}

const YAML_PATTERN = /(?<comment>#[^\n]*)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<key>^[ \t-]*[A-Za-z_][\w.-]*(?=\s*:))|(?<literal>\b(?:true|false|null|yes|no)\b)|(?<number>-?\b\d+(?:\.\d+)?\b)/gm;
function highlightYaml(source) {
  return tokenize(source, YAML_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.key !== undefined) return span('mh-key', groups.key);
    if (groups.literal !== undefined) return span('c-key', groups.literal);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const HTTP_PATTERN = /(?<comment>#[^\n]*)|(?<method>^[A-Z]+(?=\s+\S))|(?<header>^[A-Za-z][\w-]*(?=:))|(?<number>\b\d{3}\b)/gm;
function highlightHttp(source) {
  return tokenize(source, HTTP_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.method !== undefined) return span('c-key', groups.method);
    if (groups.header !== undefined) return span('mh-key', groups.header);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const MD_PATTERN = /(?<heading>^#{1,6}[ \t]+[^\n]*)|(?<code>`[^`\n]+`)|(?<link>\[[^\]]*\]\([^)]*\))|(?<emphasis>\*\*[^*\n]+\*\*)/gm;
function highlightMarkdown(source) {
  return tokenize(source, MD_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.heading !== undefined) return span('c-key', groups.heading);
    if (groups.code !== undefined) return span('c-str', groups.code);
    if (groups.link !== undefined) return span('mh-key', groups.link);
    if (groups.emphasis !== undefined) return span('c-type', groups.emphasis);
    return escapeHtml(match[0]);
  });
}

const JSON_PATTERN = /(?<key>"(?:\\.|[^"\\])*")(?=\s*:)|(?<string>"(?:\\.|[^"\\])*")|(?<literal>\b(?:true|false|null)\b)|(?<number>-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;

function highlightJson(source) {
  return tokenize(source, JSON_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.key !== undefined) return span('mh-key', groups.key);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.literal !== undefined) return span('c-key', groups.literal);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const BLOOD_PATTERN = /(?<blockComment>\/\*[\s\S]*?\*\/)|(?<comment>\/\/[^\n]*)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<annotation>@[A-Za-z_][\w.]*)|(?<keyword>\b(?:pub|fn|let|move|needs|fails|assert|struct|enum|type|trait|impl|if|else|for|while|loop|match|return|use|mod|const|static|true|false|null|where|mut|ref|in|as|break|continue|defer|unsafe|extern|export|import)\b)|(?<type>\b(?:str|Int|Float|Bool|UInt|String|Vec|Option|Result|Any|Void|Never|[A-Z][A-Za-z0-9_]*)\b)|(?<number>\b\d+(?:\.\d+)?\b)/g;

function highlightBlood(source) {
  return tokenize(source, BLOOD_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.blockComment !== undefined) return span('c-cmt', groups.blockComment);
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.annotation !== undefined) return span('c-key', groups.annotation);
    if (groups.keyword !== undefined) return span('c-key', groups.keyword);
    if (groups.type !== undefined) return span('c-type', groups.type);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const TEMPLATE_PATTERN = /(?<comment>\/\/[^\n]*)|(?<interpolation>\{\{[\s\S]*?\}\})|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<separator>^[ \t]*-{3,}[ \t]*$)|(?<markerPrefix>^[ \t]*)(?<marker>[:>])|(?<variable>@[A-Za-z_][\w.-]*)|(?<keyword>\b(?:for|in|end-for|endfor|if|else-if|else|end-if|endif|set|set-str|end-set|endset|func|end-func|endfunc|call|render-file|render-folder|copy-folder|spaceless|end-spaceless|endspaceless|announce|console-log|fatal-error|stop|run-shell-cmd|as|to|and|or|not|true|false|null)\b)|(?<number>\b\d+(?:\.\d+)?\b)/gm;

function highlightTemplate(source) {
  return tokenize(source, TEMPLATE_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.interpolation !== undefined) return span('mh-inv', groups.interpolation);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.separator !== undefined) return span('mh-cmt', groups.separator);
    if (groups.marker !== undefined) return escapeHtml(groups.markerPrefix) + span('mh-mark', groups.marker);
    if (groups.variable !== undefined) return span('c-var', groups.variable);
    if (groups.keyword !== undefined) return span('c-key', groups.keyword);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

const GRAPHQL_PATTERN = /(?<comment>#[^\n]*)|(?<string>"""[\s\S]*?"""|"(?:\\.|[^"\\])*")|(?<keyword>\b(?:scalar|type|input|enum|interface|union|schema|query|mutation|subscription|fragment|on|extend|directive|implements|repeatable)\b)|(?<type>\b(?:ID|String|Int|Float|Boolean|[A-Z][A-Za-z0-9_]*)\b)|(?<number>-?\b\d+(?:\.\d+)?\b)/g;

function highlightGraphql(source) {
  return tokenize(source, GRAPHQL_PATTERN, (match) => {
    const groups = match.groups;
    if (groups.comment !== undefined) return span('c-cmt', groups.comment);
    if (groups.string !== undefined) return span('c-str', groups.string);
    if (groups.keyword !== undefined) return span('c-key', groups.keyword);
    if (groups.type !== undefined) return span('c-type', groups.type);
    if (groups.number !== undefined) return span('c-num', groups.number);
    return escapeHtml(match[0]);
  });
}

export function highlightCode(source, language) {
  switch ((language || '').toLowerCase()) {
    case 'modelhike':
      return highlightModelHike(source);
    case 'sh':
    case 'bash':
    case 'shell':
    case 'powershell':
    case 'ps1':
      return highlightShell(source);
    case 'ts':
    case 'typescript':
    case 'tsx':
    case 'js':
    case 'javascript':
    case 'jsx':
      return highlightTypescript(source);
    case 'json':
      return highlightJson(source);
    case 'java':
      return highlightJava(source);
    case 'css':
      return highlightCss(source);
    case 'html':
    case 'htm':
      return highlightHtml(source);
    case 'yml':
    case 'yaml':
      return highlightYaml(source);
    case 'http':
      return highlightHttp(source);
    case 'md':
    case 'markdown':
      return highlightMarkdown(source);
    case 'blood':
      return highlightBlood(source);
    case 'graphql':
      return highlightGraphql(source);
    case 'teso':
    case 'ss':
      return highlightTemplate(source);
    default:
      return escapeHtml(source);
  }
}
