import { ProjectCanvas } from "@/components/projects/project-canvas"
import { pageMetadata } from "@/lib/metadata"

type Props = { params: Promise<{ owner: string; repo: string }> }

export async function generateMetadata({ params }: Props) {
  const { owner, repo } = await params
  const fullName = `${owner}/${repo}`

  return pageMetadata({
    title: fullName,
    description: `The Puzo canvas for ${fullName}: its screens side by side, served from your own computer and ready to mark up.`,
    path: `/projects/${fullName}`,
    noindex: true,
  })
}

export default async function ProjectPage({ params }: Props) {
  const { owner, repo } = await params
  return <ProjectCanvas fullName={`${owner}/${repo}`} />
}
