import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/plus-jakarta-sans/400.css'
import '@fontsource/plus-jakarta-sans/500.css'
import '@fontsource/plus-jakarta-sans/600.css'
import './index.css'
import App from './App'
import { RaizConfirmacao } from './components/Confirmar'
import { aplicarTema, temaSalvo } from './lib/tema'

aplicarTema(temaSalvo())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter><App /></BrowserRouter>
    <RaizConfirmacao />
  </StrictMode>,
)
