import { render } from 'preact';
import { App } from './ui/app/App';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
render(<App />, root);
