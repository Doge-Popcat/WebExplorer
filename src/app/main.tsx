import { createRoot } from 'react-dom/client';
import App from './App';
import './app.css';

const container = document.getElementById('root');
if (!container) throw new Error('Folio Desk: #root not found');
createRoot(container).render(<App />);
