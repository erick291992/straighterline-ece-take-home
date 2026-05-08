import Link from 'next/link'

export default function HomePage() {
  return (
    <main>
      <h1>StraighterLine Stipend Application</h1>
      <p>
        Apply for a stipend to support your Early Childhood Education
        coursework.
      </p>
      <p>
        <Link href="/apply">Start an application →</Link>
      </p>
    </main>
  )
}
