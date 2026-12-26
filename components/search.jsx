import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';

const suggestions = [
  { title: 'Try the model lab', href: '/model-lab/' },
  { title: 'Quickstart', href: '/quickstart/' },
  { title: 'CLI commands', href: '/reference/cli/' },
  { title: 'DSL specifications', href: '/reference/dsl/' },
];

function findMatches(index, query) {
  const phrase = query.toLowerCase().trim();
  if (!phrase) return suggestions;
  const words = phrase.split(/\s+/);
  return index.flatMap((entry) => {
    const title = entry.title.toLowerCase();
    const page = entry.page.toLowerCase();
    const text = entry.text.toLowerCase();
    if (!words.every((word) => title.includes(word) || page.includes(word) || text.includes(word))) return [];
    const score = (title.includes(phrase) ? 20 : 0) + (page.includes(phrase) ? 4 : 0)
      + words.filter((word) => title.includes(word)).length * 3;
    return [{ entry, score }];
  }).sort((first, second) => second.score - first.score).slice(0, 9).map(({ entry }) => entry);
}

export function Search() {
  let dialog;
  let trigger;
  let field;
  let pending;
  const [index, setIndex] = createSignal([]);
  const [query, setQuery] = createSignal('');
  const [status, setStatus] = createSignal('idle');
  const results = createMemo(() => findMatches(index(), query()));

  function openSearch() {
    if (dialog.open) return;
    dialog.showModal();
    field.focus();
    if (pending) return;
    setStatus('loading');
    pending = fetch('/search-index.json')
      .then((response) => {
        if (!response.ok) throw new Error('Search index could not be loaded');
        return response.json();
      })
      .then((entries) => {
        setIndex(entries);
        setStatus('ready');
      })
      .catch(() => {
        setStatus('error');
        pending = null;
      });
  }

  onMount(() => {
    function shortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      }
    }
    window.addEventListener('keydown', shortcut);
    onCleanup(() => window.removeEventListener('keydown', shortcut));
  });

  function submit(event) {
    event.preventDefault();
    const first = results()[0];
    if (first) {
      dialog.close();
      window.location.assign(first.href);
    }
  }

  return (
    <>
      <button type="button" class="search-trigger" ref={trigger} onClick={openSearch}>
        <span class="search-icon" aria-hidden="true" />
        <span>Search docs</span><kbd aria-hidden="true">⌘ / Ctrl K</kbd>
      </button>
      <dialog
        class="search-dialog"
        ref={dialog}
        aria-labelledby="search-title"
        onClose={() => trigger.focus()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            dialog.close();
          }
        }}
      >
        <div class="search-dialog-top">
          <h2 id="search-title">Search documentation</h2>
          <button type="button" onClick={() => dialog.close()} aria-label="Close search">×</button>
        </div>
        <form role="search" onSubmit={submit}>
          <input aria-label="Search query" placeholder="Search commands, guides, and syntax…" type="search" ref={field} value={query()} onInput={(event) => setQuery(event.currentTarget.value)} />
        </form>
        <div class="search-results">
          <Show when={query().trim()}>
            <p class="search-status" role="status">
              {status() === 'loading' ? 'Loading search…' : status() === 'error' ? 'Search could not load. Reopen search to retry.' : results().length ? `${results().length} results` : 'No results found.'}
            </p>
          </Show>
          <ul>
            <For each={results()}>{(result) => (
              <li><a href={result.href} onClick={() => dialog.close()}>
                {result.title}{result.page && result.page !== result.title && <small>{result.page}</small>}
              </a></li>
            )}</For>
          </ul>
        </div>
      </dialog>
    </>
  );
}
