import { createRoot } from 'react-dom/client';
import App from './App';
import { preloadCardImages } from './ui/CardView';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');

preloadCardImages();
createRoot(container).render(<App />);
