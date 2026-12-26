import { groups, learningPath } from '../lib/pages.mjs';
import { MarkdocContent } from './markdoc';
import { Search } from './search';

function NavigationLinks({ pages, page }) {
  return (
    <ul>
      {pages.filter(({ showInSidebar }) => showInSidebar !== false).map(({ href, title }) => {
        const current = page.href === href ? 'page' : undefined;
        const withinSection = href === '/reference/dsl/' && page.href.startsWith(href);
        return (
          <li>
            <a href={href} aria-current={current || (withinSection ? 'location' : undefined)}>{title}</a>
          </li>
        );
      })}
    </ul>
  );
}

function Navigation({ page, activeGroup }) {
  return (
    <nav aria-label="Documentation">
      {groups.map((group) => group.collapsible ? (
        <details class="nav-group nav-disclosure" open={activeGroup === group}>
          <summary>{group.title}</summary>
          <NavigationLinks pages={group.pages} page={page} />
        </details>
      ) : (
        <section class="nav-group" aria-label={group.title}>
          <p>{group.title}</p>
          <NavigationLinks pages={group.pages} page={page} />
        </section>
      ))}
    </nav>
  );
}

function Contents({ headings }) {
  const entries = headings.filter(({ level }) => level === 2 || level === 3);
  if (!entries.length) return null;

  return (
    <nav aria-label="On this page" class="contents">
      <strong>On this page</strong>
      <ul>{entries.map(({ id, title, level }) => (
        <li class={level === 3 ? 'toc-nested' : undefined}>
          <a href={`#${id}`}>{title}</a>
        </li>
      ))}</ul>
    </nav>
  );
}

function LessonNavigation({ page }) {
  const index = learningPath.findIndex(({ href }) => href === page.href);
  if (index === -1) return null;
  const previous = learningPath[index - 1];
  const next = learningPath[index + 1];
  return (
    <nav class="lesson-navigation" aria-label="Continue the HelpDesk learning path">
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

export function Document({ page, headings, tree, source, markdown }) {
  const isHome = page.href === '/';
  const group = groups.find(({ pages }) => pages.some(({ href }) => href === page.href
    || (href === '/reference/dsl/' && page.href.startsWith(href))));
  const isSpecification = page.href !== '/reference/dsl/' && page.href.startsWith('/reference/dsl/');

  return (
    <>
      <a class="skip-link" href="#main">Skip to content</a>
      <header class="masthead">
        <div class="masthead-inner">
          <a class="wordmark" href="/" aria-label="ModelHike documentation home">
            <span class="brand-icon" aria-hidden="true" />
            ModelHike <span class="brand-docs">Docs</span>
          </a>
          <Search />
          <a class="github-link" href="https://github.com/modelhike/modelhike-monorepo">GitHub <span aria-hidden="true">↗</span></a>
        </div>
      </header>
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
          {!isHome && <p class="breadcrumb">
            <a href="/">Docs</a><span aria-hidden="true">/</span>
            {isSpecification ? <a href="/reference/dsl/">DSL specifications</a> : group?.title}
          </p>}
          <MarkdocContent tree={tree} />
          <LessonNavigation page={page} />
          <footer class="doc-footer">
            <a href={source}>View page source <span aria-hidden="true">↗</span></a>
            <a href={markdown}>Markdown</a>
          </footer>
        </main>
        {!isHome && !page.wide && <Contents headings={headings} />}
      </div>
    </>
  );
}
