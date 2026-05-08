import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'StraighterLine Stipend Application',
  description: 'Apply for a stipend to support your Early Childhood Education coursework.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
