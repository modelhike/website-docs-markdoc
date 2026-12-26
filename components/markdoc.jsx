import { Dynamic } from 'solid-js/web';
import { highlightCode } from '../lib/highlight.mjs';
import { CopyButton } from './copy-button';
import { ModelLab } from './model-lab';

function Heading({ level, id, children }) {
  const element = `h${level}`;
  return (
    <Dynamic component={element} id={id}>
      {level > 1 ? (
        <a class="heading-link" href={`#${id}`}>{children}<span aria-hidden="true">#</span></a>
      ) : children}
    </Dynamic>
  );
}

const languageLabels = {
  sh: 'Shell',
  bash: 'Shell',
  shell: 'Shell',
  text: 'Output',
  json: 'JSON',
  blood: 'Blood',
  modelhike: 'ModelHike',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  powershell: 'PowerShell',
  ps1: 'PowerShell',
  teso: 'TemplateSoup',
  ss: 'SoupyScript',
};

function CodeBlock({ children, 'data-language': language }) {
  const code = [children].flat(Infinity).join('');
  const source = code.trimEnd();
  return (
    <div class="code-block">
      <div class="code-bar">
        <span>{languageLabels[language] || language || 'Code'}</span>
        <CopyButton code={source} />
      </div>
      <pre tabIndex={0}><code innerHTML={highlightCode(source, language)} /></pre>
    </div>
  );
}

function Callout({ kind, title, children }) {
  return (
    <aside class={`callout callout-${kind}`}>
      <strong>{title}</strong>
      {children}
    </aside>
  );
}

function Step({ number, children }) {
  return (
    <section class="step">
      <span class="step-number" aria-label={`Step ${number}`}>{number}</span>
      <div>{children}</div>
    </section>
  );
}

function Hero({ title, highlight, description, children }) {
  return (
    <section class="hero">
      <div class="hero-copy">
        <h1>{title} <span>{highlight}</span></h1>
        <p>{description}</p>
        <div class="hero-actions">
          <a class="primary-link" href="/guides/model/">Write your first model <span aria-hidden="true">→</span></a>
          <a class="secondary-link" href="/model-lab/">Try the model lab</a>
        </div>
      </div>
      {children}
    </section>
  );
}

function HeroExample({ children }) {
  return (
    <figure class="hero-example">
      <figcaption class="example-title">HelpDesk <span aria-hidden="true">→</span> Requester.ts</figcaption>
      {children}
    </figure>
  );
}

function CardGrid({ children }) {
  return <div class="card-grid">{children}</div>;
}

function LearningPath({ children }) {
  return <nav class="learning-path" aria-label="HelpDesk learning path">{children}</nav>;
}

function Card({ title, href, children }) {
  return (
    <a class="task-card" href={href}>
      <strong>{title}<span aria-hidden="true">↗</span></strong>
      {children}
    </a>
  );
}

function Table({ children }) {
  return <div class="table-wrap" tabIndex={0} role="region" aria-label="Reference table"><table>{children}</table></div>;
}

const components = { Heading, CodeBlock, Callout, Step, Hero, HeroExample, CardGrid, Card, LearningPath, DocTable: Table, ModelLab };

function renderNode(node) {
  if (Array.isArray(node)) return node.map(renderNode);
  if (node?.$$mdtype !== 'Tag') return node;
  return <Dynamic component={components[node.name] || node.name} {...node.attributes}>
    {node.name === 'CodeBlock' ? node.children : renderNode(node.children)}
  </Dynamic>;
}

export function MarkdocContent({ tree }) {
  return renderNode(tree);
}
