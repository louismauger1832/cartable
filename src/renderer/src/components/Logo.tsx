/** Le cartable stylisé (même dessin que resources/icon.svg, sans la tuile). */
export function Logo({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="40 46 176 170" aria-hidden>
      <path d="M100 86V72a18 18 0 0 1 18-18h20a18 18 0 0 1 18 18v14" fill="none" stroke="#8199c6" strokeWidth="14" strokeLinecap="round" />
      <rect x="46" y="80" width="164" height="130" rx="26" fill="#5874a8" />
      <path
        d="M46 106a26 26 0 0 1 26-26h112a26 26 0 0 1 26 26v22c0 8-5 13-13 15l-64 14a24 24 0 0 1-10 0l-64-14c-8-2-13-7-13-15z"
        fill="#8199c6"
      />
      <rect x="111" y="136" width="34" height="36" rx="10" fill="#e6e8eb" />
    </svg>
  )
}
