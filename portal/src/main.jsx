import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig, MotionGlobalConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import App from './App';
import { AppProvider } from './context/AppContext';
import './index.css';

// Debug aid for screenshots of a background tab: localStorage['tt.still'] = '1' skips animations
if (localStorage.getItem('tt.still') === '1') MotionGlobalConfig.skipAnimations = true;

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 15000, refetchOnWindowFocus: true, retry: 1 } }
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <MotionConfig reducedMotion="user">
          <AppProvider>
            <App />
            <Toaster position="top-right" offset={76} gap={10} visibleToasts={4} toastOptions={{ unstyled: false }} richColors closeButton={false} />
          </AppProvider>
        </MotionConfig>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
