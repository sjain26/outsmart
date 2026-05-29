import React from 'react'
import ReactDOM from 'react-dom/client'
import OverlayPanel from './components/OverlayPanel'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div style={{ padding: 8, background: 'transparent', minHeight: '100vh' }}>
      <OverlayPanel />
    </div>
  </React.StrictMode>
)
