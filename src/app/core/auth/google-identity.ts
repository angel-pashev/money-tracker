/** Minimal typings + loader for Google Identity Services (OAuth token model). */

export interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken(overrides?: {
    prompt?: '' | 'consent' | 'select_account';
    hint?: string;
  }): void;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type: string; message?: string }) => void;
  }): GoogleTokenClient;
  /** People can untick single permissions on Google's screen and still get a token. */
  hasGrantedAllScopes(response: GoogleTokenResponse, scope: string): boolean;
}

declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } };
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let loading: Promise<GoogleOAuth2> | null = null;

export function loadGoogleIdentity(): Promise<GoogleOAuth2> {
  if (window.google) return Promise.resolve(window.google.accounts.oauth2);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () =>
      window.google ? resolve(window.google.accounts.oauth2) : reject(new Error('GIS missing'));
    script.onerror = () => {
      loading = null;
      reject(new Error('Google входът не се зареди'));
    };
    document.head.appendChild(script);
  });
  return loading;
}
