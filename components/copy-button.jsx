import { createSignal } from 'solid-js';

export function CopyButton(props) {
  const [feedback, setFeedback] = createSignal(null);
  const status = () => feedback()?.code === props.code ? feedback().message : (props.label || 'Copy');

  async function copy() {
    const code = props.code;
    try {
      await navigator.clipboard.writeText(code);
      setFeedback({ code, message: 'Copied' });
    } catch {
      setFeedback({ code, message: 'Copy unavailable' });
    }
  }

  return <button class="copy-button" type="button" onClick={copy} aria-live="polite">{status()}</button>;
}
