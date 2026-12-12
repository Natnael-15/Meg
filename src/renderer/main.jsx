import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import App from './App';
import Companion from './Companion';

class Boundary extends React.Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="startup">
          <h1>Meg couldn’t open this view.</h1>
          <p>{this.state.error.message}</p>
          <button className="primary" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      );
    return this.props.children;
  }
}
if (window.companion) document.documentElement.classList.add('floating');
document.documentElement.dataset.theme = localStorage.getItem('theme') === 'night' ? 'night' : 'day';
createRoot(document.getElementById('root')).render(<Boundary>{window.companion ? <Companion /> : <App />}</Boundary>);
