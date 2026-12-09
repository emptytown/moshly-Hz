import { render } from 'preact';
import './styles/app.css';
import { App } from './ui/App';
import { createMoshlyGate } from './lib/moshlyGate';

// A Moshly account is needed to use Hz, like every Moshly app (moshly.io issues ?token=).
const gate = createMoshlyGate({ app: 'hz' });

void gate.ensure().then((result) => {
  if (result.status === 'error') gate.showBlocked(result.message);
  if (result.status !== 'ok') return;
  render(<App />, document.getElementById('root')!);
});
