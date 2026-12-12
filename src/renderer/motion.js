import { Component, createElement, createRef } from 'react';
import './motion.css';

// Retain a closing surface only for its CSS exit. No DOM copies, snapshots of
// user input, global listeners, or timers. The workspace stays interactive.
function visible(children) {
  return Array.isArray(children) ? children.some(Boolean) : !!children;
}

export class Presence extends Component {
  host = createRef();
  state = { content: this.props.children, leaving: false, enter: false, version: 0 };

  static getDerivedStateFromProps({ children }, state) {
    if (visible(children)) {
      return {
        content: children,
        leaving: false,
        enter: state.enter || !visible(state.content) || state.leaving,
        // A quick reopen gets a fresh form and its normal focus lifecycle.
        version: state.version + Number(state.leaving),
      };
    }
    if (!visible(state.content) || state.leaving) return null;
    return { leaving: true };
  }

  componentDidUpdate(_, previous) {
    if (!this.state.leaving || previous.leaving) return;
    const host = this.host.current;
    const node = host.firstElementChild;
    // Drop the native modal's focus trap and let the browser restore focus
    // immediately. CSS briefly keeps only its noninteractive surface visible.
    if (node?.matches('dialog[open]')) node.close();
    if (host.contains(document.activeElement)) document.activeElement.blur();
    host.setAttribute('aria-hidden', 'true');
    const exit = node?.getAnimations?.().find((animation) => animation.animationName?.startsWith('meg-exit-'));
    if (!exit) {
      this.setState({ content: null, leaving: false });
      return;
    }
    const finish = () => {
      if (this.host.current === host && this.state.leaving) {
        this.setState({ content: null, leaving: false });
      }
    };
    // A live reduced-motion preference change cancels pending animations.
    exit.finished.then(finish, finish);
  }

  render() {
    const { content, enter, leaving, version } = this.state;
    if (!visible(content)) return null;
    return createElement(
      'div',
      {
        key: version,
        ref: this.host,
        className: 'meg-presence',
        inert: leaving || undefined,
        'data-motion': leaving ? 'exit' : enter ? 'enter' : undefined,
      },
      content,
    );
  }
}
