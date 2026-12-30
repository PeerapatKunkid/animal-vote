import '@fontsource-variable/anuphan'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadData } from './data/load'

// Start the download before React renders; the 3D chunk loads in parallel.
const data = loadData()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App data={data} />
  </StrictMode>,
)
