import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';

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

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function Highlighted(props) {
  const parts = () => {
    const words = props.query.toLowerCase().trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
    if (!words.length) return [props.text];
    const regex = new RegExp(`(${words.join('|')})`, 'gi');
    return props.text.split(regex);
  };
  return <>{parts().map((part, index) => index % 2 ? <mark>{part}</mark> : part)}</>;
}

function snippetFor(text, query) {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const phrase = query.trim().toLowerCase();
  if (!phrase) return clean.slice(0, 140);
  const firstWord = phrase.split(/\s+/)[0];
  const at = clean.toLowerCase().indexOf(firstWord);
  if (at === -1) return clean.slice(0, 140);
  const start = Math.max(0, at - 50);
  const end = Math.min(clean.length, at + 110);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

export function Search() {
  let dialog;
  let trigger;
  let field;
  let pending;
  const [index, setIndex] = createSignal([]);
  const [query, setQuery] = createSignal('');
  const [status, setStatus] = createSignal('idle');
  const [activeIndex, setActiveIndex] = createSignal(0);
  const [open, setOpen] = createSignal(false);
  const [shortcutLabel, setShortcutLabel] = createSignal('⌘ / Ctrl K');
  const matches = createMemo(() => findMatches(index(), query()));
  const results = createMemo(() => {
    const found = matches();
    if (found.length || !query().trim() || status() !== 'ready') return found;
    return suggestions;
  });
  const activeId = () => results().length ? `search-result-${activeIndex()}` : undefined;

  createEffect(() => {
    const id = activeId();
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
  });

  function loadIndex() {
    if (index().length) {
      setStatus('ready');
      return Promise.resolve();
    }
    if (pending) return pending;
    setStatus('loading');
    pending = fetch('/search-index.json')
      .then((response) => {
        if (!response.ok) throw new Error('Search index could not be loaded');
        return response.json();
      })
      .then((entries) => {
        setIndex(entries);
        setStatus('ready');
        setActiveIndex(0);
      })
      .catch(() => {
        setStatus('error');
        pending = null;
      });
    return pending;
  }

  function prefetch() {
    if (index().length || pending) return;
    void loadIndex();
  }

  function openSearch() {
    if (dialog.open) return;
    setActiveIndex(0);
    setOpen(true);
    dialog.showModal();
    field.focus();
    void loadIndex();
  }

  function closeSearch() {
    setQuery('');
    setOpen(false);
    dialog.close();
  }

  function navigate(href) {
    closeSearch();
    window.location.assign(href);
  }

  onMount(() => {
    const platform = navigator.userAgentData?.platform || navigator.platform || '';
    setShortcutLabel(/mac/i.test(platform) ? '⌘K' : 'Ctrl K');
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
    const first = results()[activeIndex()] || results()[0];
    if (first) navigate(first.href);
  }

  function onInputKeyDown(event) {
    const count = results().length;
    if (!count) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((value) => (value + 1) % count);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((value) => (value - 1 + count) % count);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(count - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const result = results()[activeIndex()] || results()[0];
      if (result) navigate(result.href);
    }
  }

  const resultsLabel = () => {
    if (status() === 'loading') return 'Searching';
    if (status() === 'error') return 'Search';
    if (!query().trim()) return 'Jump to';
    if (!matches().length) return 'Suggestions';
    return 'Results';
  };

  const statusText = () => {
    if (status() === 'loading') return 'Loading search…';
    if (status() === 'error') return 'Search could not load. Reopen search to retry.';
    if (query().trim() && status() === 'ready' && !matches().length) return 'No results found. Try a suggestion.';
    return '';
  };

  return (
    <>
      <button
        type="button"
        class="search-trigger"
        ref={trigger}
        onClick={openSearch}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        aria-haspopup="dialog"
      >
        <span class="search-icon" aria-hidden="true" />
        <span>Search docs</span><kbd aria-hidden="true">{shortcutLabel()}</kbd>
      </button>
      <dialog
        class="search-dialog"
        ref={dialog}
        aria-labelledby="search-title"
        onClose={() => {
          setOpen(false);
          trigger.focus();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            closeSearch();
          }
        }}
      >
        <h2 id="search-title" class="sr-only">Search documentation</h2>
        <div class="search-dialog-top">
          <span class="search-icon search-input-icon" aria-hidden="true" />
          <form role="search" onSubmit={submit}>
            <input
              aria-label="Search query"
              aria-autocomplete="list"
              aria-controls="search-results"
              aria-expanded={open() ? 'true' : 'false'}
              aria-activedescendant={activeId()}
              placeholder="Search commands, guides, and syntax…"
              type="search"
              role="combobox"
              ref={field}
              value={query()}
              onInput={(event) => {
              setQuery(event.currentTarget.value);
              setActiveIndex(0);
            }}
              onKeyDown={onInputKeyDown}
            />
          </form>
          <button class="search-close" type="button" onClick={closeSearch} aria-label="Close search"><kbd>esc</kbd></button>
        </div>
        <div class="search-results">
          <div class="search-results-head">
            <span class="search-results-label">{resultsLabel()}</span>
            <Show when={query().trim() && status() === 'ready' && matches().length > 0}>
              <span class="search-results-count">{matches().length} {matches().length === 1 ? 'result' : 'results'}</span>
            </Show>
          </div>
          <Show when={statusText()}>
            <p class="search-status" role="status">{statusText()}</p>
          </Show>
          <ul id="search-results" role="listbox" aria-label="Search results">
            <For each={results()}>{(result, position) => (
              <li
                id={`search-result-${position()}`}
                role="option"
                aria-selected={activeIndex() === position() ? 'true' : 'false'}
                onMouseMove={() => setActiveIndex(position())}
              >
                <a href={result.href} onClick={() => closeSearch()} tabIndex={-1}>
                  <span class="search-result-icon" aria-hidden="true">#</span>
                  <span class="search-result-body">
                    <strong><Highlighted text={result.title} query={query()} /></strong>
                    {result.page && result.page !== result.title && <small><Highlighted text={result.page} query={query()} /></small>}
                    <Show when={result.text}>
                      <span class="search-snippet"><Highlighted text={snippetFor(result.text, query())} query={query()} /></span>
                    </Show>
                  </span>
                  <span class="search-result-enter" aria-hidden="true">↵</span>
                </a>
              </li>
            )}</For>
          </ul>
        </div>
        <div class="search-footer" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>esc</kbd> close</span>
          <span class="search-footer-spacer" />
          <span>ModelHike Docs</span>
        </div>
      </dialog>
    </>
  );
}
