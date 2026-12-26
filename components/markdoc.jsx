import { Dynamic } from 'solid-js/web';
import { highlightCode } from '../lib/highlight.mjs';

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
  txt: 'Output',
  json: 'JSON',
  blood: 'Blood',
  modelhike: 'ModelHike',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TypeScript',
  js: 'JavaScript',
  javascript: 'JavaScript',
  jsx: 'JavaScript',
  graphql: 'GraphQL',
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
        <div class="code-actions">
          <button class="copy-button" type="button" data-copy="code-block">Copy</button>
          {language === 'modelhike' && <a class="try-lab-link" href="/model-lab/" data-try-lab="true">Try in lab</a>}
        </div>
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

function CardVisual({ kind }) {
  if (kind === 'lab') {
    return (
      <div class="card-visual card-visual-lab" aria-hidden="true">
        <div class="cv-lab-top"><span class="cv-lab-dot" />Verify <span class="cv-pill">Verified</span></div>
        <div class="cv-lab-states"><span>OPEN</span><i>→</i><span>IN_PROGRESS</span><i>→</i><span>RESOLVED</span></div>
        <div class="cv-lab-meta"><span>7 states</span><span>12 transitions</span><span>0 violations</span></div>
      </div>
    );
  }
  if (kind === 'diff') {
    return (
      <div class="card-visual card-visual-diff" aria-hidden="true">
        <div class="cv-diff-line cv-diff-del">- * owner: Reference@Customer</div>
        <div class="cv-diff-line cv-diff-add">+ * owner: Reference@Reporter</div>
        <div class="cv-diff-line cv-diff-ctx">  Requester → Reporter</div>
      </div>
    );
  }
  if (kind === 'layers') {
    return (
      <div class="card-visual card-visual-layers" aria-hidden="true">
        <span>model.modelhike</span><span>validate</span><span>generate</span>
      </div>
    );
  }
  return null;
}

function CardGrid({ layout, children }) {
  return <div class={`card-grid card-grid-${layout || 'default'}`}>{children}</div>;
}

function LearningPath({ eyebrow, meta, children }) {
  return (
    <nav class="learning-path" aria-label="HelpDesk learning path">
      {(eyebrow || meta) && <div class="learning-path-head">
        {eyebrow && <span class="section-eyebrow">{eyebrow}</span>}
        {meta && <span class="learning-path-meta">{meta}</span>}
      </div>}
      {children}
    </nav>
  );
}

function Card({ title, href, eyebrow, tone = 'plain', size = 'normal', visual, children }) {
  return (
    <a class={`task-card task-card-${tone} task-card-${size}`} href={href}>
      {visual && <CardVisual kind={visual} />}
      <div class="task-card-head">
        {eyebrow && <span class="task-card-eyebrow">{eyebrow}</span>}
        <strong>{title}<span class="task-card-arrow" aria-hidden="true">↗</span></strong>
      </div>
      <div class="task-card-copy">{children}</div>
    </a>
  );
}

function Pipeline({ eyebrow, title, children }) {
  return (
    <section class="pipeline" aria-label={title || 'How ModelHike works'}>
      {(eyebrow || title) && <div class="pipeline-head">
        {eyebrow && <span class="section-eyebrow">{eyebrow}</span>}
        {title && <h2>{title}</h2>}
      </div>}
      <div class="pipeline-track">{children}</div>
    </section>
  );
}

function PipelineStage({ index, title, href, description }) {
  return (
    <a class="pipeline-stage" href={href}>
      <span class="pipeline-index">{index}</span>
      <strong>{title}</strong>
      <span class="pipeline-copy">{description}</span>
      <span class="pipeline-arrow" aria-hidden="true">→</span>
    </a>
  );
}

function Table({ children }) {
  return <div class="table-wrap" tabIndex={0} role="region" aria-label="Reference table"><table>{children}</table></div>;
}

function hashText(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function Tabs({ tabs, renderNode, islands }) {
  const id = `tabs-${hashText(tabs.map((tab) => tab.title).join('|'))}`;
  return (
    <div class="tabs" data-tabs>
      <div class="tab-list" role="tablist" aria-label="Examples">
        {tabs.map((tab, index) => (
          <button
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={index === 0 ? 'true' : 'false'}
            tabIndex={index === 0 ? 0 : -1}
          >
            {tab.title}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          class="tab-panel"
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          hidden={index !== 0}
        >
          {renderNode(tab.content, islands)}
        </div>
      ))}
    </div>
  );
}

const components = { Heading, CodeBlock, Callout, Step, Hero, HeroExample, CardGrid, Card, LearningPath, Pipeline, PipelineStage, DocTable: Table };

function renderNode(node, islands) {
  if (Array.isArray(node)) return node.map((child) => renderNode(child, islands));
  if (node?.$$mdtype !== 'Tag') return node;
  if (node.name === 'ModelLab') {
    return <div id="model-lab-island" class="island" data-initial-source={islands?.modelLabSource || ''} innerHTML={islands?.modelLabHtml || ''} />;
  }
  if (node.name === 'Tabs') {
    const tabs = node.children
      .filter((child) => child?.$$mdtype === 'Tag' && child.name === 'Tab')
      .map((child) => ({ title: child.attributes.title, content: child.children }));
    return <Tabs tabs={tabs} renderNode={renderNode} islands={islands} />;
  }
  if (node.name === 'CodeBlock') {
    return <Dynamic component={components.CodeBlock} {...node.attributes}>
      {node.children}
    </Dynamic>;
  }
  return <Dynamic component={components[node.name] || node.name} {...node.attributes}>
    {renderNode(node.children, islands)}
  </Dynamic>;
}

export function MarkdocContent({ tree, islands }) {
  return renderNode(tree, islands);
}
