import { render } from 'preact'
import './styles/app.scss'
import App from './App'

render(<App />, document.getElementById('root')!)

// what makes the app installable; only in a build, so Vite's dev server is
// left alone. See public/sw.js
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
