'use client';

import { useEffect, useRef } from 'react';

interface TawkToWindow extends Window {
  Tawk_API?: any;
  Tawk_LoadStart?: Date;
}

export default function LiveChat() {
  const tawkScriptLoaded = useRef(false);
  const lastUserEmail = useRef<string | null>(null);

  useEffect(() => {
    // Don't load Tawk on admin routes
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      return;
    }

    // Only load chat in dashboard (authenticated routes)
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/dashboard')) {
      return;
    }

    const loadTawk = async () => {
      try {
        // Fetch user profile to get email and phone
        const res = await fetch('/api/user/profile', { 
          credentials: 'include',
          cache: 'no-store'
        });
        
        if (!res.ok) {
          console.error('[v0] Profile API returned status:', res.status);
          return;
        }

        const userProfile = await res.json();
        
        // Validate user data exists
        if (!userProfile || !userProfile.email) {
          console.error('[v0] Invalid user profile data');
          return;
        }

        console.log('[v0] Fetched user email:', userProfile.email);

        // If user hasn't changed, don't reload
        if (lastUserEmail.current === userProfile.email && tawkScriptLoaded.current) {
          console.log('[v0] Same user, skipping Tawk reload');
          return;
        }

        lastUserEmail.current = userProfile.email;

        // Clear previous Tawk session before loading new one
        const tawkWindow = window as TawkToWindow;
        if (tawkWindow.Tawk_API) {
          console.log('[v0] Clearing previous Tawk session');
          tawkWindow.Tawk_API.logout?.();
          // Delay to ensure logout completes
          await new Promise(resolve => setTimeout(resolve, 500));
        }

        // Remove existing script if present
        const existingScript = document.querySelector('script[src*="embed.tawk.to"]');
        if (existingScript) {
          existingScript.remove();
          tawkScriptLoaded.current = false;
          delete (window as any).Tawk_API;
        }

        // Create and load Tawk script
        const script = document.createElement('script');
        script.src = 'https://embed.tawk.to/6b340f0966c8514443296e37/1kb1llfat';
        script.async = true;
        script.charset = 'UTF-8';
        script.setAttribute('crossorigin', '*');

        // After script loads, set visitor identification with user data
        script.onload = () => {
          tawkScriptLoaded.current = true;
          console.log('[v0] Tawk script loaded, setting visitor data');

          const tawkWindow = window as TawkToWindow;
          
          // Retry logic for API availability
          let retries = 0;
          const maxRetries = 5;
          const retryDelay = 300;

          const setVisitorData = () => {
            if (tawkWindow.Tawk_API && userProfile.email) {
              try {
                console.log('[v0] Setting visitor email:', userProfile.email);
                tawkWindow.Tawk_API.setVisitorName(userProfile.full_name || userProfile.email);
                tawkWindow.Tawk_API.setVisitorEmail(userProfile.email);
                
                // Add phone to custom visitor data if available
                if (userProfile.phone) {
                  console.log('[v0] Setting visitor phone');
                  tawkWindow.Tawk_API.addAttribute('Phone', userProfile.phone, 'text');
                }
                
                console.log('[v0] Visitor data set successfully');
              } catch (err) {
                console.error('[v0] Error setting visitor data:', err);
              }
            } else if (retries < maxRetries) {
              retries++;
              console.log(`[v0] Retrying Tawk API (${retries}/${maxRetries})...`);
              setTimeout(setVisitorData, retryDelay);
            } else {
              console.error('[v0] Failed to set visitor data after retries');
            }
          };

          setVisitorData();
        };

        script.onerror = () => {
          console.error('[v0] Failed to load Tawk script');
          tawkScriptLoaded.current = false;
        };

        document.body.appendChild(script);
      } catch (error) {
        console.error('[v0] Chat loading error:', error);
      }
    };

    loadTawk();

    // Cleanup on unmount
    return () => {
      // Don't need to cleanup Tawk as it persists for the session
    };
  }, []);

  return null;
}
