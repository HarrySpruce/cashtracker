import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { monzoApi } from './services/monzoApi';
import MigrationTool from './utils/migrationTool';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import MobileStatements from './components/MobileStatements';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      // Check if there's a mobile token in the URL
      const urlParams = new URLSearchParams(window.location.search);
      const mobileToken = urlParams.get('token');
      
      if (mobileToken) {
        console.log('Mobile token found in URL, attempting authentication...');
        
        try {
          const response = await fetch('/api/auth/mobile-login', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mobileToken }),
          });
          
          if (response.ok) {
            console.log('Mobile authentication successful');
            // Clean up the URL by removing the token parameter
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.delete('token');
            window.history.replaceState({}, '', newUrl.toString());
          } else {
            console.warn('Mobile authentication failed:', await response.text());
          }
        } catch (error) {
          console.error('Mobile authentication error:', error);
        }
      }
      
      const authenticated = await monzoApi.isAuthenticated();
      setIsAuthenticated(authenticated);
      
      // If authenticated, attempt auto-sync from backend to localStorage
      if (authenticated) {
        const migrationTool = new MigrationTool();
        try {
          const synced = await migrationTool.autoSyncOnLoad();
          if (synced) {
            console.log('Auto-sync completed successfully');
          }
        } catch (error) {
          console.warn('Auto-sync failed:', error);
        }
      }
      
      setIsLoading(false);
    };
    checkAuth();
  }, []);

  const handleAuthSuccess = () => {
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { credentials: 'include' });
    setIsAuthenticated(false);
  };

  if (isLoading) {
    return <div>Loading...</div>;
  }

  return (
    <Router>
      <Routes>
        {/* Main dashboard - requires authentication */}
        <Route 
          path="/" 
          element={
            isAuthenticated ? (
              <Dashboard onLogout={handleLogout} />
            ) : (
              <Auth onAuthSuccess={handleAuthSuccess} />
            )
          } 
        />
        
        {/* Mobile statements page - requires authentication but mobile-optimized */}
        <Route 
          path="/mobile-statements" 
          element={
            isAuthenticated ? (
              <MobileStatements />
            ) : (
              <Navigate to="/" replace />
            )
          } 
        />
        
        {/* Redirect any unknown routes to home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default App;
