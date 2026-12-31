import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from "./contexts/AuthContext";
import { CampusProvider } from "./contexts/CampusContext";
import AuthStartupGate from "./components/AuthStartupGate";
import ErrorBoundary from "./components/ui/ErrorBoundary";

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <AuthStartupGate>
          <CampusProvider>
            <App />
          </CampusProvider>
        </AuthStartupGate>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
)
