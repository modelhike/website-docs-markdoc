import { hydrate } from 'solid-js/web';
import { ModelLab } from '../components/model-lab.jsx';

export function mountModelLab() {
  const root = document.getElementById('model-lab-island');
  if (!root || root.dataset.hydrated) return;
  root.dataset.hydrated = 'true';
  hydrate(
    () => <ModelLab initialSource={root.dataset.initialSource} />,
    root,
    { renderId: 'lab-' },
  );
}
