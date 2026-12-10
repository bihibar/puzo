"use client"

import * as React from "react"

import styles from "./hero-demo.module.css"

// A faux Puzo window that plays one story on a loop: pick the comment tool,
// comment on a button, start the changes, Claude works, the button changes and
// a pull request opens. Authored, not recorded: the cursor goes to elements
// marked with data-target and their positions are measured, never hard-coded.

const W = 640
const H = 420
// the window runs off the bottom of its band by this much
const CROP = 56
const SIDEBAR = 128
const NOTE = "Make this button bigger"
const LINES = [
  "Reading app/sign-in/page.tsx",
  "Making the button bigger",
  "Opening a pull request",
]

type Scene = {
  tool: "select" | "comment"
  selected: boolean
  composer: boolean
  typed: number
  pin: "none" | "open" | "done"
  running: boolean
  lines: number
  done: boolean
  bigger: boolean
}

const START: Scene = {
  tool: "select",
  selected: false,
  composer: false,
  typed: 0,
  pin: "none",
  running: false,
  lines: 0,
  done: false,
  bigger: false,
}

// The frame people see when motion is reduced, or before it plays: the result.
const POSTER: Scene = {
  ...START,
  pin: "done",
  lines: LINES.length,
  done: true,
  bigger: true,
}

function HeroDemo() {
  const host = React.useRef<HTMLDivElement>(null)
  const stage = React.useRef<HTMLDivElement>(null)
  const cursor = React.useRef<HTMLDivElement>(null)
  const [scale, setScale] = React.useState(1)
  // narrow columns leave the screen list off the left edge, so the canvas stays readable
  const [compact, setCompact] = React.useState(false)
  const [scene, setScene] = React.useState<Scene>(POSTER)
  const [playing, setPlaying] = React.useState(false)

  // fit the 640 × 420 design to the column
  React.useLayoutEffect(() => {
    const el = host.current!
    const fit = () => {
      const narrow = el.clientWidth < 560
      setCompact(narrow)
      setScale(el.clientWidth / (narrow ? W - SIDEBAR : W))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  React.useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let alive = true
    let visible = true
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(host.current!)

    const wait = (ms: number) =>
      new Promise<void>((done) => {
        const step = () => {
          if (!alive) return
          // hold the story still while it's off screen
          if (!visible) return void setTimeout(step, 250)
          done()
        }
        setTimeout(step, ms)
      })

    const set = (patch: Partial<Scene>) =>
      setScene((s) => ({ ...s, ...patch }))

    // move the cursor to the middle of a target, in design pixels
    const move = async (target: string, ms = 850, dx = 0, dy = 0) => {
      const s = stage.current, c = cursor.current
      const el = s?.querySelector<HTMLElement>(`[data-target="${target}"]`)
      if (!s || !c || !el) return
      const k = s.getBoundingClientRect().width / W
      const a = el.getBoundingClientRect(), b = s.getBoundingClientRect()
      const x = (a.left - b.left + a.width / 2) / k + dx
      const y = (a.top - b.top + a.height / 2) / k + dy
      c.style.transitionDuration = `${ms}ms`
      c.style.translate = `${x}px ${y}px`
      await wait(ms)
    }
    const click = async () => {
      cursor.current?.setAttribute("data-press", "")
      await wait(140)
      cursor.current?.removeAttribute("data-press")
      await wait(120)
    }
    const rest = (ms: number) => {
      const c = cursor.current
      if (!c) return
      c.style.transitionDuration = `${ms}ms`
      c.style.translate = `${W - 90}px ${H - CROP - 60}px`
    }

    async function play() {
      setScene(START)
      setPlaying(true)
      rest(0)
      await wait(900)
      while (alive) {
        await move("comment-tool")
        await click()
        set({ tool: "comment" })
        await wait(300)
        await move("button", 900, 18, 2)
        await click()
        set({ selected: true, composer: true })
        await wait(350)
        for (let i = 1; i <= NOTE.length; i++) {
          set({ typed: i })
          await wait(i % 5 === 0 ? 95 : 55)
        }
        await wait(450)
        set({ composer: false, pin: "open", tool: "select" })
        await wait(500)
        await move("start", 950)
        await click()
        set({ running: true, selected: false })
        for (let i = 1; i <= LINES.length; i++) {
          await wait(i === 1 ? 600 : 1050)
          set({ lines: i })
        }
        await wait(800)
        set({ bigger: true, pin: "done", running: false, done: true })
        rest(1200)
        await wait(3400)
        // the canvas clears for the next round
        setScene(START)
        await wait(1100)
      }
    }
    play()
    return () => {
      alive = false
      io.disconnect()
    }
  }, [])

  const s = scene
  return (
    <div
      ref={host}
      className={styles.host}
      style={{ height: (H - CROP) * scale, clipPath: compact ? "inset(-60px 0 0 0)" : undefined }}
      role="img"
      aria-label="Puzo's canvas: a comment on the sign-in button asks to make it bigger, Claude Code makes the change, and a pull request opens."
    >
      <div
        ref={stage}
        className={styles.stage}
        style={{ width: W, height: H, scale: String(scale), translate: compact ? `${-SIDEBAR * scale}px 0` : undefined }}
        aria-hidden
      >
        <div className={styles.window}>
          <div className={styles.titlebar}>
            <span className={styles.lights}>
              <i /> <i /> <i />
            </span>
            <span className={styles.address}>localhost:4900</span>
            <span
              className={styles.start}
              data-target="start"
              data-state={s.running ? "running" : s.done ? "done" : "idle"}
            >
              <span key={s.running ? "r" : s.done ? "d" : "i"} className={styles.startLabel}>
                {s.running ? (
                  <>
                    <span className={styles.spinner} /> Claude is working
                  </>
                ) : s.done ? (
                  "Changes ready"
                ) : (
                  <>
                    <Play /> Start changes
                  </>
                )}
              </span>
            </span>
          </div>

          <div className={styles.body}>
            <aside className={styles.sidebar}>
              <span className={styles.label}>Screens</span>
              {["Home", "Sign in", "Pricing", "Settings", "Billing"].map((name) => (
                <span
                  key={name}
                  className={styles.row}
                  data-current={name === "Sign in" || undefined}
                >
                  <span className={styles.hash}>#</span>
                  {name}
                  {name === "Sign in" && s.pin !== "none" && (
                    <span className={styles.count} data-done={s.pin === "done" || undefined}>1</span>
                  )}
                </span>
              ))}
            </aside>

            <div className={styles.canvas}>
              {/* neighbours, cut by the canvas edge */}
              <Frame className={styles.ghostRight} name="Pricing" />

              <div className={styles.frameName}>
                <span>02</span> Sign in
                {s.done && <span className={styles.changed}>Changed</span>}
              </div>
              <div className={styles.frame}>
                <div className={styles.page}>
                  <span className={styles.logo} />
                  <span className={styles.title}>Welcome back</span>
                  <span className={styles.bar} style={{ width: 150 }} />
                  <span className={styles.field} />
                  <span className={styles.field} />
                  <span
                    className={styles.cta}
                    data-target="button"
                    data-selected={s.selected || undefined}
                    data-bigger={s.bigger || undefined}
                  >
                    Sign in
                    {s.pin !== "none" && (
                      <span className={styles.pin} data-done={s.pin === "done" || undefined}>
                        {s.pin === "done" ? <Check /> : "1"}
                      </span>
                    )}
                    <span className={styles.composer} data-open={s.composer || undefined}>
                      <span className={styles.composerText}>
                        {NOTE.slice(0, s.typed)}
                        <span className={styles.caret} />
                      </span>
                      <span className={styles.composerEl}>button &quot;Sign in&quot;</span>
                    </span>
                  </span>
                  <span className={styles.bar} style={{ width: 90, marginTop: 4 }} />
                </div>
              </div>

              <div className={styles.status} data-open={s.lines > 0 || s.done || undefined}>
                <span className={styles.statusHead}>
                  <span className={styles.dot} data-done={s.done || undefined} />
                  {s.done ? "Pull request #12 opened" : "Claude Code is making your change"}
                </span>
                {LINES.slice(0, s.lines).map((line, i) => (
                  <span key={line} className={styles.line} data-last={i === s.lines - 1 || undefined}>
                    {line}
                  </span>
                ))}
              </div>

              <div className={styles.dock}>
                <span className={styles.tool} data-on={s.tool === "select" || undefined}>
                  <Arrow />
                </span>
                <span
                  className={styles.tool}
                  data-on={s.tool === "comment" || undefined}
                  data-target="comment-tool"
                >
                  <Bubble />
                </span>
                <span className={styles.tool}>
                  <Plus />
                </span>
              </div>
            </div>
          </div>
        </div>

        <div
          ref={cursor}
          className={styles.cursor}
          data-hidden={!playing || undefined}
          style={{ translate: `${W - 90}px ${H - CROP - 60}px` }}
        >
          <svg width="20" height="22" viewBox="0 0 20 22">
            <path
              d="M2 1.5v16.6l4.6-4.4 3 6.8 2.7-1.2-3-6.6h6.3L2 1.5z"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </div>
  )
}

function Frame({ className, name }: { className: string; name: string }) {
  return (
    <div className={className}>
      <div className={styles.frameName}>{name}</div>
      <div className={styles.frame}>
        <div className={styles.page}>
          <span className={styles.logo} />
          <span className={styles.bar} style={{ width: 120, height: 9 }} />
          <span className={styles.bar} style={{ width: 160 }} />
          <span className={styles.bar} style={{ width: 130 }} />
        </div>
      </div>
    </div>
  )
}

const Play = () => (
  <svg width="9" height="10" viewBox="0 0 9 10" fill="currentColor">
    <path d="M1 1.2v7.6a.6.6 0 0 0 .9.5l6.3-3.8a.6.6 0 0 0 0-1L1.9.7a.6.6 0 0 0-.9.5z" />
  </svg>
)
const Check = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 5.3 4.1 7.3 8 2.8" />
  </svg>
)
const Arrow = () => (
  <svg width="13" height="14" viewBox="0 0 20 22" fill="currentColor">
    <path d="M2 1.5v16.6l4.6-4.4 3 6.8 2.7-1.2-3-6.6h6.3L2 1.5z" />
  </svg>
)
const Bubble = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 3c5 0 9 3.4 9 7.7s-4 7.7-9 7.7c-1 0-2-.1-2.9-.4L4.5 20l1.2-3.6C4 15 3 13 3 10.7 3 6.4 7 3 12 3z" />
  </svg>
)
const Plus = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export { HeroDemo }
