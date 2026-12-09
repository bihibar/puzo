import { AppHeader } from "@/components/projects/app-header"
import { ProjectsDashboard } from "@/components/projects/projects-dashboard"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Projects",
  description:
    "Your Puzo projects: every repository you have connected, each with its own canvas of screens.",
  path: "/projects",
  noindex: true,
})

export default function ProjectsPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader />
      <ProjectsDashboard />
    </div>
  )
}
