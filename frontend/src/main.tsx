import { createRoot } from 'react-dom/client'
import App from './App'
import { useLang } from './lib/i18n'
import './index.css'

/** A language change remounts the app: every text re-renders and server-written text is fetched again. */
function Root() {
  const lang = useLang()
  return <App key={lang} />
}
createRoot(document.getElementById('root')!).render(<Root />)
