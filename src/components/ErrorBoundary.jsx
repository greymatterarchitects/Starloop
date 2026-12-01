import { Component } from 'react';

/** If one page hits a bad piece of data, show a small recovery card instead of a blank white app. */
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('Page error:', error); }
  retry = () => {
    // Saved page data may be what broke it: clear it, then reload fresh.
    Object.keys(localStorage).filter((k) => k.startsWith('starloop:cache:') || k.startsWith('starloop:fc:')).forEach((k) => localStorage.removeItem(k));
    location.reload();
  };
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page" style={{ display: 'grid', placeItems: 'center', minHeight: '60vh', textAlign: 'center', padding: 24 }}>
        <div>
          <h2 style={{ margin: '0 0 8px' }}>Something went wrong</h2>
          <p style={{ margin: '0 0 16px', color: '#6a5b7a' }}>This page couldn't load. Refreshing usually fixes it.</p>
          <button type="button" className="club-btn club-btn--primary" onClick={this.retry}>Reload</button>
        </div>
      </div>
    );
  }
}
