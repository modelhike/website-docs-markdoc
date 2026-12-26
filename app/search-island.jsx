import { hydrate } from 'solid-js/web';
import { Search } from '../components/search.jsx';

export function mountSearch() {
  const root = document.getElementById('search-island');
  if (!root || root.dataset.hydrated) return;
  root.dataset.hydrated = 'true';
  hydrate(() => <Search />, root, { renderId: 'search-' });
}
