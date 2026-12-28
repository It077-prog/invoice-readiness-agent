import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { KEY } from './store'
import './style.css'

/** Shows a way out instead of a blank page, for example when the saved work cannot be used. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="wrap">
        <h1>Something went wrong</h1>
        <p>Reload the page first. If that does not help, remove the work saved in this browser and start again.</p>
        <div className="actions">
          <button className="primary" onClick={() => location.reload()}>Reload</button>
          <button onClick={() => { localStorage.removeItem(KEY); location.reload() }}>Remove saved work</button>
        </div>
      </main>
    )
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>)
