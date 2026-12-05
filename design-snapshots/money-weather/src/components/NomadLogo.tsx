export default function NomadLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" role="img" aria-label="NOMAD">
        <path d="M24.5 7.5A12 12 0 1 0 24.5 24.5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M28 10.5V21.5" stroke="#FF9500" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      {!compact && <span className="text-[15px] font-semibold tracking-[0.22em]">NOMAD</span>}
    </div>
  )
}
