import { ArrowUp, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AppError, messageOf } from '../lib/errors.ts'
import { answerLocally } from '../lib/localAnswers.ts'
import type { ChatMessage } from '../lib/repo.ts'
import { useArchive } from '../state/archive.tsx'
import { Logo } from '../ui/Logo.tsx'
import { IconButton, Page } from '../ui/kit.tsx'

interface Entry extends ChatMessage { local?: boolean; failed?: boolean }

const SUGGESTIONS = [
  'Which products can still be returned?', 'How much do I spend on subscriptions?', 'Which warranties expire soon?',
  'What did I buy last month?', 'How much have I spent on clothing this year?', 'What is my most expensive purchase?',
]
const NO_AI = 'I can’t work that one out without AI, which isn’t switched on here. I can still tell you what you can return, what your subscriptions cost, which warranties are ending, what’s coming up, and what you bought in a period, a category or a store.'

export function Ask() {
  const { archive, now, repo } = useArchive()
  const [entries, setEntries] = useState<Entry[]>([])
  const [text, setText] = useState('')
  const [thinking, setThinking] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (entries.length) end.current?.scrollIntoView({ block: 'end' }) }, [entries, thinking])

  const ask = async (question: string) => {
    if (!question.trim() || thinking) return
    const next: Entry[] = [...entries, { role: 'user', content: question.trim() }]
    setEntries(next)
    setText('')
    setThinking(true)
    let reply: Entry
    try {
      // Failed answers aren't part of the conversation; neither is the question before them.
      const history = next.filter((m, i) => !m.failed && !next[i + 1]?.failed)
      const recent = history.slice(-11)
      const messages = recent.slice(recent.findIndex((m) => m.role === 'user')).map(({ role, content }) => ({ role, content: content.slice(0, 4000) }))
      reply = { role: 'assistant', content: await repo.ask(messages) }
    } catch (e) {
      const noAi = e instanceof AppError && ['ai_not_configured', 'ai_daily_limit'].includes(e.code)
      const answer = noAi ? answerLocally(archive, question, now) : null
      reply = answer ? { role: 'assistant', content: answer, local: true }
        : { role: 'assistant', content: e instanceof AppError && e.code === 'ai_not_configured' ? NO_AI : messageOf(e), failed: true }
    }
    setEntries([...next, reply])
    setThinking(false)
    box.current?.focus()
  }

  return (
    <Page title="Ask KEEPER" narrow actions={entries.length > 0 && <IconButton icon={RotateCcw} label="Start over" onClick={() => setEntries([])} />}>
      <div className="chat" aria-live="polite">
        {!entries.length && (
          <div className="ask-start">
            <p>Ask about anything in your archive. Answers come only from what you’ve saved.</p>
            <div className="suggestions">{SUGGESTIONS.map((s) => <button type="button" key={s} onClick={() => ask(s)}>{s}</button>)}</div>
          </div>
        )}
        {entries.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' && <Logo size={24} />}
            <div>{m.role === 'user' ? m.content : <Answer text={m.content} />}{m.local && <small className="hint">Looked up in your archive, without AI</small>}</div>
          </div>
        ))}
        {thinking && <div className="msg assistant" role="status"><Logo size={24} /><div className="thinking">Looking through your archive</div></div>}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void ask(text) }}>
        <textarea ref={box} rows={1} aria-label="Your question" placeholder="What can I still return?" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(text) } }} />
        <button type="submit" aria-label="Ask" disabled={!text.trim() || thinking}><ArrowUp size={20} /></button>
      </form>
    </Page>
  )
}

/** Bold and lists, as React elements. Nothing in an answer can become markup. */
function Answer({ text }: { text: string }) {
  const bold = (line: string): ReactNode[] => line.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))
  const blocks: ReactNode[] = []
  let items: string[] = []
  const flush = () => {
    if (items.length) blocks.push(<ul key={blocks.length}>{items.map((t, i) => <li key={i}>{bold(t)}</li>)}</ul>)
    items = []
  }
  for (const line of text.split('\n')) {
    const item = /^\s*(?:[-*•]|\d+\.)\s+(.*)/.exec(line)
    if (item) items.push(item[1])
    else {
      flush()
      if (line.trim()) blocks.push(<p key={blocks.length}>{bold(line)}</p>)
    }
  }
  flush()
  return <>{blocks}</>
}
