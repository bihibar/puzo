/**
 * A plain link to the canvas Puzo serves on this computer. It doesn't check whether Puzo is
 * running: a page that asks localhost gets a browser permission prompt for every visitor.
 */
function RunningBanner() {
  return (
    <p className="text-[13px] text-muted-foreground">
      Already running?{" "}
      <a
        href="http://localhost:4900"
        className="text-foreground underline decoration-foreground/30 underline-offset-4 outline-none transition-[text-decoration-color] duration-(--duration-fast) hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        Open your canvas
      </a>
    </p>
  )
}

export { RunningBanner }
