/** NOMAD mark redrawn on the pixel grid: the broken ring and the orange bar, plus the wordmark in the arcade face. */
export default function NomadLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <svg width="28" height="28" viewBox="0 0 14 14" role="img" aria-label="NOMAD" shapeRendering="crispEdges">
        <path fill="#F4F1E8" d="M4 1h6v2H4zM2 3h2v2H2zM1 5h2v4H1zM2 9h2v2H2zM4 11h6v2H4z" />
        <path fill="#FF8A1F" d="M11 4h2v6h-2z" />
      </svg>
      {!compact && <span className="px text-[13px] text-text-primary">NOMAD</span>}
    </div>
  )
}
