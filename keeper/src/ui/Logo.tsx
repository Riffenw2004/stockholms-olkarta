/** A K cut into a card with a filed-in corner. */
export const Logo = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
    <path d="M8 1h11.5L31 12.5V24a7 7 0 0 1-7 7H8a7 7 0 0 1-7-7V8a7 7 0 0 1 7-7Z" fill="var(--accent)" />
    <path d="M10 8v16M21 9.5 10.6 17M14.4 14.4 21.5 24" stroke="var(--on-accent)" strokeWidth="3.2" fill="none" />
  </svg>
)
