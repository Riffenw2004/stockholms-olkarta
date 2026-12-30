import { Logo } from './Logo.tsx'
import { Button } from './kit.tsx'

export const Splash = () => (
  <div className="splash" role="status" aria-label="Loading">
    <Logo size={44} />
  </div>
)

export const LoadError = ({ message, retry }: { message: string; retry(): void }) => (
  <div className="splash">
    <Logo size={44} />
    <p>{message}</p>
    <Button onClick={retry}>Try again</Button>
  </div>
)
