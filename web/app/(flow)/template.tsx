// A template remounts on every navigation, so each step enters the same way.
export default function FlowTemplate({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex animate-in flex-col gap-8 duration-300 ease-out fill-mode-both fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
      {children}
    </div>
  )
}
