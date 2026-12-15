import './styles.css';
import { mountStudioApp } from './app';

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('Studio root element #app not found');
  }
  mountStudioApp(root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
