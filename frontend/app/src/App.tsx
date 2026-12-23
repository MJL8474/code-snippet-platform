import { Navigate, Route, Routes } from 'react-router'
import { Toaster } from 'sonner'
import { Layout } from '@/components/Layout'
import { SnippetListPage } from '@/pages/SnippetListPage'
import { SnippetDetailPage } from '@/pages/SnippetDetailPage'
import { SnippetEditorPage } from '@/pages/SnippetEditorPage'

export default function App() {
  return (
    <>
      <Layout>
        <Routes>
          <Route path="/" element={<SnippetListPage />} />
          <Route path="/snippets/new" element={<SnippetEditorPage />} />
          <Route path="/snippets/:id" element={<SnippetDetailPage />} />
          <Route path="/snippets/:id/edit" element={<SnippetEditorPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          style: {
            background: '#1b1b1b',
            border: '1px solid #333',
            color: '#eee',
            borderRadius: '4px',
          },
        }}
      />
    </>
  )
}
