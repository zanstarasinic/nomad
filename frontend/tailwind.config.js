export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    // Sidebar vs phone tab bar: a phone held sideways is wide but short, so it keeps the tab bar.
    screens: { desk: { raw: '(min-width: 768px) and (min-height: 540px)' } },
    colors: {
      canvas: 'var(--bg-canvas)', sidebar: 'var(--bg-sidebar)', surface: 'var(--bg-surface)', 'surface-hover': 'var(--bg-elevated)', elevated: 'var(--bg-elevated)',
      border: 'var(--border-subtle)', control: 'var(--border-control)',
      'text-primary': 'var(--text-primary)', 'text-secondary': 'var(--text-secondary)',
      'chart-blue': 'var(--chart-blue)', 'chart-violet': 'var(--chart-violet)', 'chart-mint': 'var(--chart-mint)',
      'chart-amber': 'var(--chart-amber)', 'chart-orange': 'var(--chart-orange)',
      'nomad-blue': 'var(--chart-blue)', 'nomad-orange': 'var(--chart-orange)',
    },
    fontFamily: {
      sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Helvetica Neue"', 'sans-serif'],
      px: ['"Press Start 2P"', 'monospace'],
    },
  } },
}
