import { RiArrowRightLine, RiPushpin2Fill } from "@remixicon/react"

import { Logo } from "@/components/brand/logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Design system",
  description:
    "The Puzo design system: rose, mauve and white color tokens, the Inter type scale, spacing, radius, elevation and motion.",
  path: "/design-system",
  noindex: true,
})

const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]

const roles = [
  {
    name: "background",
    fill: "bg-background",
    text: "text-foreground",
    use: "Page",
  },
  {
    name: "card",
    fill: "bg-card",
    text: "text-card-foreground",
    use: "Raised surfaces",
  },
  {
    name: "primary",
    fill: "bg-primary",
    text: "text-primary-foreground",
    use: "The one main action",
  },
  {
    name: "primary-subtle",
    fill: "bg-primary-subtle",
    text: "text-primary-subtle-foreground",
    use: "Selected, success marks",
  },
  {
    name: "secondary",
    fill: "bg-secondary",
    text: "text-secondary-foreground",
    use: "Second actions",
  },
  {
    name: "muted",
    fill: "bg-muted",
    text: "text-muted-foreground",
    use: "Quiet fills, helper text",
  },
  {
    name: "accent",
    fill: "bg-accent",
    text: "text-accent-foreground",
    use: "Hover, active rows",
  },
  {
    name: "destructive",
    fill: "bg-destructive/10",
    text: "text-destructive",
    use: "Errors, deleting",
  },
]

const type = [
  {
    name: "type-display",
    className: "type-display",
    spec: "34–48 / 600 / -0.032em",
    sample: "Every screen on one canvas",
  },
  {
    name: "type-h1",
    className: "type-h1",
    spec: "26–30 / 600 / -0.024em",
    sample: "Connect your first project",
  },
  {
    name: "type-h2",
    className: "type-h2",
    spec: "22 / 600 / -0.019em",
    sample: "Connect Claude",
  },
  {
    name: "type-h3",
    className: "type-h3",
    spec: "18 / 600 / -0.014em",
    sample: "Your projects",
  },
  {
    name: "type-title",
    className: "type-title",
    spec: "15 / 550 / -0.009em",
    sample: "Claude is connected",
  },
  {
    name: "type-body-lg",
    className: "type-body-lg",
    spec: "16 / 400 / 1.6",
    sample: "Puzo is free. It runs on your own Claude.",
  },
  {
    name: "type-body",
    className: "type-body",
    spec: "14 / 400 / 1.55",
    sample: "Open a terminal in your project and run one command.",
  },
  {
    name: "type-caption",
    className: "type-caption",
    spec: "12 / 500 / 1.35",
    sample: "Step 2 of 2",
  },
  {
    name: "type-overline",
    className: "type-overline",
    spec: "11 / 600 / +0.06em",
    sample: "Primitives",
  },
]

const spacing = [
  {
    name: "control",
    className: "w-control",
    value: "8px",
    use: "Icon to label, inside a control",
  },
  {
    name: "stack",
    className: "w-stack",
    value: "16px",
    use: "Between related elements",
  },
  {
    name: "group",
    className: "w-group",
    value: "24px",
    use: "Between groups, card padding",
  },
  {
    name: "section",
    className: "w-section",
    value: "64px",
    use: "Between page sections",
  },
  {
    name: "gutter",
    className: "w-gutter",
    value: "16–32px",
    use: "Page side padding, fluid",
  },
]

const radii = [
  { name: "sm", className: "rounded-sm", value: "6px", use: "Small accents" },
  { name: "md", className: "rounded-md", value: "8px", use: "Menu items" },
  {
    name: "lg",
    className: "rounded-lg",
    value: "10px",
    use: "Logo mark, focus outlines",
  },
  { name: "xl", className: "rounded-xl", value: "14px", use: "Icon tiles" },
  {
    name: "2xl",
    className: "rounded-2xl",
    value: "18px",
    use: "Items, alerts",
  },
  {
    name: "3xl",
    className: "rounded-3xl",
    value: "22px",
    use: "Inputs, badges",
  },
  {
    name: "4xl",
    className: "rounded-4xl",
    value: "26px",
    use: "Buttons, cards",
  },
]

const shadows = [
  { name: "xs", className: "shadow-xs", use: "Resting controls" },
  { name: "sm", className: "shadow-sm", use: "Raised rows" },
  { name: "md", className: "shadow-md", use: "Cards" },
  { name: "lg", className: "shadow-lg", use: "Popovers, menus" },
  { name: "xl", className: "shadow-xl", use: "Dialogs" },
]

const motion = [
  {
    name: "--ease-out",
    value: "cubic-bezier(0.23, 1, 0.32, 1)",
    use: "Anything entering or leaving",
  },
  {
    name: "--ease-in-out",
    value: "cubic-bezier(0.77, 0, 0.175, 1)",
    use: "Things moving while on screen",
  },
  {
    name: "--ease-drawer",
    value: "cubic-bezier(0.32, 0.72, 0, 1)",
    use: "Sheets and drawers",
  },
  { name: "--duration-fast", value: "120ms", use: "Press, hover, color" },
  {
    name: "--duration-base",
    value: "180ms",
    use: "Small things entering or leaving",
  },
  { name: "--duration-slow", value: "260ms", use: "Panels, step changes" },
]

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-group">
      <div className="flex max-w-prose flex-col gap-1">
        <h2 id={id} className="type-h2">
          {title}
        </h2>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  )
}

function Ramp({ name }: { name: "rose" | "mauve" }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="type-overline text-muted-foreground">{name}</h3>
      <ul className="grid grid-cols-6 gap-2 sm:grid-cols-11">
        {steps.map((step) => (
          <li key={step} className="flex flex-col gap-1">
            <span
              className="h-12 rounded-xl ring-1 ring-foreground/5"
              style={{ background: `var(--color-${name}-${step})` }}
            />
            <span className="type-caption text-muted-foreground tabular-nums">
              {step}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Row({
  name,
  value,
  use,
  children,
}: {
  name: string
  value?: string
  use: string
  children: React.ReactNode
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-group gap-y-2 py-3">
      <div className="flex w-32 shrink-0 items-center">{children}</div>
      <code className="w-36 shrink-0 type-caption">{name}</code>
      {value && (
        <span className="w-44 shrink-0 text-muted-foreground tabular-nums">
          {value}
        </span>
      )}
      <span className="text-muted-foreground">{use}</span>
    </li>
  )
}

export default function DesignSystemPage() {
  return (
    <main className="mx-auto flex max-w-page flex-col gap-section px-gutter py-section">
      <header className="flex max-w-prose flex-col gap-stack">
        <Logo />
        <h1 className="type-display text-balance">Design system</h1>
        <p className="type-body-lg text-pretty text-muted-foreground">
          Rose for action, mauve for everything neutral, white for surfaces. One
          typeface, a 4px grid and one radius knob. Components use the semantic
          tokens only; the primitives underneath can change without touching
          them. Press{" "}
          <kbd className="font-sans font-medium text-foreground">D</kbd> to see
          dark mode.
        </p>
      </header>

      <Section
        id="primitives"
        title="Color primitives"
        description="The raw palette. Never used directly in a component: pick a role below instead."
      >
        <Ramp name="rose" />
        <Ramp name="mauve" />
        <div className="flex flex-col gap-2">
          <h3 className="type-overline text-muted-foreground">White</h3>
          <span className="h-12 w-24 rounded-xl bg-white ring-1 ring-foreground/10" />
        </div>
      </Section>

      <Section
        id="roles"
        title="Color roles"
        description="What components actually use. Each fill ships with the text color that is readable on it."
      >
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {roles.map((role) => (
            <li
              key={role.name}
              className={`flex min-h-28 flex-col justify-between rounded-2xl p-4 ring-1 ring-foreground/5 ${role.fill} ${role.text}`}
            >
              <code className="type-caption">{role.name}</code>
              <span>{role.use}</span>
            </li>
          ))}
        </ul>
        <ul className="flex flex-wrap gap-x-group gap-y-2 text-muted-foreground">
          <li className="flex items-center gap-control">
            <span className="size-3 rounded-full bg-border" /> border
          </li>
          <li className="flex items-center gap-control">
            <span className="size-3 rounded-full bg-ring" /> ring
          </li>
          <li className="flex items-center gap-control">
            <span className="size-3 rounded-full bg-success" /> success
          </li>
          <li className="flex items-center gap-control">
            <span className="size-3 rounded-full bg-warning" /> warning
          </li>
          <li className="flex items-center gap-control">
            <span className="size-3 rounded-full bg-destructive" /> destructive
          </li>
        </ul>
      </Section>

      <Section
        id="type"
        title="Type"
        description="Inter everywhere: primary, secondary and headings. Use the type-* utilities instead of mixing size, weight and tracking by hand."
      >
        <ul className="flex flex-col">
          {type.map((item, index) => (
            <li key={item.name}>
              {index > 0 && <Separator />}
              <div className="flex flex-col gap-1 py-4 md:flex-row md:items-baseline md:gap-group">
                <div className="flex w-64 shrink-0 items-baseline gap-stack">
                  <code className="w-28 shrink-0 type-caption">
                    {item.name}
                  </code>
                  <span className="type-caption text-muted-foreground tabular-nums">
                    {item.spec}
                  </span>
                </div>
                <span className={`min-w-0 ${item.className}`}>
                  {item.sample}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="spacing"
        title="Spacing"
        description="Everything sits on a 4px grid (p-4 is 16px). Five distances have names, so layouts say what they mean: gap-stack, px-gutter, py-section."
      >
        <ul className="flex flex-col divide-y">
          {spacing.map((item) => (
            <Row
              key={item.name}
              name={item.name}
              value={item.value}
              use={item.use}
            >
              <span className={`h-4 rounded-sm bg-primary ${item.className}`} />
            </Row>
          ))}
        </ul>
      </Section>

      <Section
        id="radius"
        title="Radius"
        description="One knob, --radius, at 10px. Every step is a multiple of it, so the whole interface gets rounder or sharper together."
      >
        <ul className="flex flex-col divide-y">
          {radii.map((item) => (
            <Row
              key={item.name}
              name={`rounded-${item.name}`}
              value={item.value}
              use={item.use}
            >
              <span
                className={`size-14 border-t-2 border-l-2 border-primary bg-primary-subtle ${item.className}`}
              />
            </Row>
          ))}
        </ul>
      </Section>

      <Section
        id="elevation"
        title="Elevation"
        description="Five soft shadows, tinted with mauve so they belong to the palette. Higher means closer to the person."
      >
        <ul className="grid grid-cols-2 gap-group sm:grid-cols-5">
          {shadows.map((item) => (
            <li
              key={item.name}
              className={`flex min-h-28 flex-col justify-between rounded-2xl bg-card p-4 ring-1 ring-foreground/5 ${item.className}`}
            >
              <code className="type-caption">shadow-{item.name}</code>
              <span className="text-muted-foreground">{item.use}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="motion"
        title="Motion"
        description="Short and quiet. Things ease out when they arrive, and nothing in the interface takes longer than 300ms."
      >
        <ul className="flex flex-col divide-y">
          {motion.map((item) => (
            <li
              key={item.name}
              className="flex flex-wrap gap-x-group gap-y-1 py-3"
            >
              <code className="w-36 shrink-0 type-caption">{item.name}</code>
              <span className="w-64 shrink-0 text-muted-foreground tabular-nums">
                {item.value}
              </span>
              <span className="text-muted-foreground">{item.use}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="components"
        title="Components"
        description="shadcn/ui in the Luma style, on Base UI. They read the tokens above, so there is nothing to restyle per component."
      >
        <div className="flex flex-wrap items-center gap-control">
          <Button>
            Continue
            <RiArrowRightLine data-icon="inline-end" />
          </Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Delete</Button>
          <Button variant="link">Link</Button>
          <Button disabled>Disabled</Button>
        </div>
        <div className="flex flex-wrap items-center gap-control">
          <Badge>
            <RiPushpin2Fill data-icon="inline-start" />
            Pinned
          </Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="destructive">Failed</Badge>
        </div>
        <Field className="max-w-form">
          <FieldLabel htmlFor="ds-input">Label</FieldLabel>
          <Input id="ds-input" placeholder="Placeholder" />
          <FieldDescription>
            Helper text sits under the control.
          </FieldDescription>
        </Field>
      </Section>
    </main>
  )
}
