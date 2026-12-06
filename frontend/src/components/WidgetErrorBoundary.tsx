import { Component, type ReactNode } from 'react'
import { t } from '../lib/i18n'

/** Keeps one broken chart from taking the page down: a calm card with a retry instead. */
export default class WidgetErrorBoundary extends Component<{ children: ReactNode; className?: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error('Widget failed', error) }
  render() {
    if (!this.state.failed) return this.props.children
    return <section role="alert" className={`card flex flex-col items-start justify-center gap-3 min-h-[160px] ${this.props.className ?? ''}`}>
      <p className="font-medium">{t('Prikaz podatkov ni uspel', 'Could not show this data')}</p>
      <p className="text-sm text-text-secondary">{t('Ta del se ni mogel narisati. Ostali deli strani delujejo.', 'This part could not be drawn. The rest of the page works.')}</p>
      <button className="btn" onClick={() => this.setState({ failed: false })}>{t('Poskusi znova', 'Try again')}</button>
    </section>
  }
}
