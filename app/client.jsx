import { hydrate } from 'solid-js/web';
import { Document } from '../components/document.jsx';
import '@fontsource-variable/inter';
import '@fontsource-variable/geist-mono';
import './docs.css';
import './lab.css';

const element = document.getElementById('docs-root');
const data = document.getElementById('docs-page');
if (element && data) hydrate(() => <Document {...JSON.parse(data.textContent)} />, element);
