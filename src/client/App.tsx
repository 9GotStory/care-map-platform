import { Route, Routes } from 'react-router';
import { HealthPage } from '@/routes/health-page';

export function App() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <span className="text-sm font-semibold tracking-tight">Care Map</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <Routes>
          <Route path="/" element={<HealthPage />} />
        </Routes>
      </main>
    </div>
  );
}
