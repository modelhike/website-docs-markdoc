import { adjacentPages, groups, learningPath } from '../lib/pages.mjs';
import { MarkdocContent } from './markdoc';

const topNavigation = [
  { title: 'Guides', href: '/guides/model/' },
  { title: 'Reference', href: '/reference/cli/' },
  { title: 'Blueprints', href: '/blueprints/' },
  { title: 'Model lab', href: '/model-lab/' },
];

function sectionFor(page, group) {
  if (!page || page.href === '/') return null;
  if (page.href === '/model-lab/') return 'Model lab';
  if (page.href.startsWith('/blueprints/')) return 'Blueprints';
  if (page.href.startsWith('/reference/') || group?.title === 'Reference' || group?.title === 'Package internals') return 'Reference';
  return 'Guides';
}

function NavigationLinks({ pages, page }) {
  return (
    <ul>
      {pages.filter(({ showInSidebar }) => showInSidebar !== false).map(({ href, title }) => {
        const current = page?.href === href ? 'page' : undefined;
        const withinSection = href === '/reference/dsl/' && page?.href.startsWith(href);
        return (
          <li>
            <a href={href} aria-current={current || (withinSection ? 'location' : undefined)}>{title}</a>
          </li>
        );
      })}
    </ul>
  );
}

function groupContains(group, page) {
  return group.pages.some(({ href }) => page?.href === href
    || (href === '/reference/dsl/' && page?.href.startsWith(href)));
}

function Navigation({ page, activeGroup }) {
  return (
    <nav aria-label="Documentation">
      <a class="nav-lab-card" href="/model-lab/">
        <span class="nav-lab-kicker"><span class="nav-lab-dot" aria-hidden="true" />Interactive</span>
        <strong>Model lab</strong>
        <span class="nav-lab-sub">Run checks in your browser <span aria-hidden="true">→</span></span>
      </a>
      {groups.map((group) => {
        const active = groupContains(group, page);
        const className = `nav-group${active ? ' nav-group-active' : ''}${group.collapsible ? ' nav-disclosure' : ''}`;
        return group.collapsible ? (
          <details class={className} open={activeGroup === group || active}>
            <summary>{group.title}</summary>
            <NavigationLinks pages={group.pages} page={page} />
          </details>
        ) : (
          <section class={className} aria-label={group.title}>
            <p>{group.title}</p>
            <NavigationLinks pages={group.pages} page={page} />
          </section>
        );
      })}
    </nav>
  );
}

function Masthead({ page, group, islands }) {
  const active = sectionFor(page, group);
  return (
    <header class="masthead">
      <div class="masthead-inner">
        <a class="wordmark" href="/" aria-label="ModelHike documentation home">
          <span class="brand-icon" aria-hidden="true" />
          ModelHike <span class="brand-docs">Docs</span>
        </a>
        <div id="search-island" class="island" innerHTML={islands.searchHtml} />
        <a class="github-link" href="https://github.com/modelhike/modelhike-monorepo">GitHub <span aria-hidden="true">↗</span></a>
      </div>
      <nav class="masthead-nav" aria-label="Primary">
        {topNavigation.map((item) => (
          <a href={item.href} aria-current={active === item.title ? 'page' : undefined}>{item.title}</a>
        ))}
      </nav>
    </header>
  );
}

function TocLinks({ headings }) {
  return (
    <ul>{headings.filter(({ level }) => level === 2 || level === 3).map(({ id, title, level }) => (
      <li class={level === 3 ? 'toc-nested' : undefined}>
        <a href={`#${id}`}>{title}</a>
      </li>
    ))}</ul>
  );
}

function Contents({ headings }) {
  if (!headings.some(({ level }) => level === 2 || level === 3)) return null;

  return (
    <nav aria-label="On this page" class="toc">
      <strong>On this page</strong>
      <TocLinks headings={headings} />
    </nav>
  );
}

function PageRail({ headings, page, source, markdown }) {
  return (
    <aside class="contents page-rail" aria-label="Page tools">
      <DocActions page={page} source={source} markdown={markdown} vertical />
      <Contents headings={headings} />
    </aside>
  );
}

function MobileContents({ headings }) {
  if (!headings.some(({ level }) => level === 2 || level === 3)) return null;

  return (
    <details class="mobile-contents">
      <summary>On this page</summary>
      <nav aria-label="On this page">
        <TocLinks headings={headings} />
      </nav>
    </details>
  );
}

function LessonNavigation({ page }) {
  const index = learningPath.findIndex(({ href }) => href === page.href);
  const links = index === -1 ? adjacentPages(page) : {
    previous: learningPath[index - 1],
    next: learningPath[index + 1],
  };
  const { previous, next } = links;
  if (!previous && !next) return null;
  return (
    <nav class="lesson-navigation" aria-label="Continue reading">
      {previous && <a href={previous.href} rel="prev">
        <span><span aria-hidden="true">← </span>Previous</span>
        <strong>{previous.title}</strong>
      </a>}
      {next && <a class="next-lesson" href={next.href} rel="next">
        <span>Next<span aria-hidden="true"> →</span></span>
        <strong>{next.title}</strong>
      </a>}
    </nav>
  );
}

function DocActions({ page, source, markdown, vertical = false }) {
  return (
    <div class={`doc-actions${vertical ? ' doc-actions-vertical' : ''}`} role="group" aria-label="Page actions">
      {vertical && <span class="doc-actions-label">Page</span>}
      <button class="text-action" type="button" data-copy-page={markdown}>Copy page</button>
      <a href={source}>{page.packageName ? 'View source' : 'Edit this page'} <span aria-hidden="true">↗</span></a>
      <a href={markdown}>Markdown</a>
    </div>
  );
}

export function Document({ page, headings, tree, source, markdown, islands = { searchHtml: '' } }) {
  const isHome = page.href === '/';
  const group = groups.find(({ pages }) => pages.some(({ href }) => href === page.href
    || (href === '/reference/dsl/' && page.href.startsWith(href))));
  const isSpecification = page.href !== '/reference/dsl/' && page.href.startsWith('/reference/dsl/');

  return (
    <>
      <a class="skip-link" href="#main">Skip to content</a>
      <Masthead page={page} group={group} islands={islands} />
      <div class={`site-grid${isHome || page.wide ? ' wide-grid' : ''}`}>
        <aside class="desktop-nav"><Navigation page={page} activeGroup={group} /></aside>
        <div class="mobile-navigation">
          <details class="mobile-nav">
            <summary>Browse documentation</summary>
            <Navigation page={page} activeGroup={group} />
          </details>
          <a class="mobile-lab-link" href="/model-lab/" aria-current={page.href === '/model-lab/' ? 'page' : undefined}>Try the model lab</a>
        </div>
        <main id="main" class={isHome ? 'home-content' : 'doc-content'} tabIndex={-1}>
          {!isHome && (
            <div class="breadcrumb-bar">
              <p class="breadcrumb">
                <a href="/">Docs</a><span aria-hidden="true">/</span>
                {isSpecification ? <a href="/reference/dsl/">DSL specifications</a> : <span>{group?.title}</span>}
                <span aria-hidden="true">/</span>
                <span aria-current="page">{page.title}</span>
              </p>
            </div>
          )}
          {!isHome && !page.wide && <div class="mobile-doc-actions"><DocActions page={page} source={source} markdown={markdown} /></div>}
          {!isHome && !page.wide && <MobileContents headings={headings} />}
          <MarkdocContent tree={tree} islands={islands} />
          <LessonNavigation page={page} />
        </main>
        {!isHome && !page.wide && <PageRail headings={headings} page={page} source={source} markdown={markdown} />}
      </div>
    </>
  );
}

export function NotFound({ islands = { searchHtml: '' } }) {
  const page = { href: '/404/', title: 'Page not found' };
  return (
    <>
      <a class="skip-link" href="#main">Skip to content</a>
      <Masthead page={page} islands={islands} />
      <div class="site-grid wide-grid">
        <aside class="desktop-nav"><Navigation page={page} /></aside>
        <div class="mobile-navigation">
          <details class="mobile-nav">
            <summary>Browse documentation</summary>
            <Navigation page={page} />
          </details>
          <a class="mobile-lab-link" href="/model-lab/">Try the model lab</a>
        </div>
        <main id="main" class="not-found" tabIndex={-1}>
          <p class="breadcrumb"><a href="/">Docs</a><span aria-hidden="true">/</span><span aria-current="page">Page not found</span></p>
          <h1>Page not found</h1>
          <p>The page you requested does not exist or has moved. Try one of these starting points:</p>
          <ul class="not-found-links">
            <li><a href="/">Documentation home</a></li>
            <li><a href="/quickstart/">Quickstart</a></li>
            <li><a href="/concepts/">Core concepts</a></li>
            <li><a href="/model-lab/">Try the model lab</a></li>
            <li><a href="/reference/cli/">CLI reference</a></li>
          </ul>
        </main>
      </div>
    </>
  );
}
