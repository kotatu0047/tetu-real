import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { DiagOverlay } from './render/DiagOverlay'

const diag =
  new URLSearchParams(window.location.search).get('diag') === 'kami-itabashi'

createRoot(document.getElementById('root')!).render(
  <StrictMode>{diag ? <DiagOverlay /> : <App />}</StrictMode>,
)
