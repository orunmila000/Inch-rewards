import { Navigate } from 'react-router-dom';

/**
 * Legacy callback route retained for old bookmarks and installed clients.
 * This app now uses its own account/session flow, not the MetaGPT auth bridge.
 */
export default function AuthCallback() {
  return <Navigate to="/" replace />;
}
