/**
 * Says so when the browser has no network, and again when it comes back.
 *
 * A godown's Wi-Fi drops. Without this the first sign of it is a weighment
 * that will not save, after the lorry is already on the bridge - the operator
 * reads "Couldn't reach the server" and cannot tell a dead network from a dead
 * server. The banner moves that warning before the work instead of after it.
 *
 * It reports the browser's own view, which only knows whether this machine has
 * a network at all - it cannot tell whether our server is up. So the wording
 * stays with what it actually knows, and the saved-work line is the part that
 * matters: nothing typed is lost by waiting.
 */
import { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import './ConnectionBanner.css';

export default function ConnectionBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  // Shown only just after a reconnection, so the usual state is no banner at all.
  const [justBack, setJustBack] = useState(false);

  useEffect(() => {
    const goOffline = () => { setOnline(false); setJustBack(false); };
    const goOnline = () => { setOnline(true); setJustBack(true); };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  useEffect(() => {
    if (!justBack) return undefined;
    const t = setTimeout(() => setJustBack(false), 4000);
    return () => clearTimeout(t);
  }, [justBack]);

  if (online && !justBack) return null;

  return (
    <div className={`connbar${online ? ' connbar--back' : ''}`} role="status" aria-live="polite">
      {online
        ? <><Wifi size={15} aria-hidden="true" /><span>Back online. Try that again.</span></>
        : <><WifiOff size={15} aria-hidden="true" /><span><b>No network.</b> Nothing will save until it is back &mdash; what you have typed stays on screen.</span></>}
    </div>
  );
}
