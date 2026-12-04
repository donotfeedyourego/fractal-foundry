import { useEffect, useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { Button } from './ui';
import { useLocalState } from '../lib/hooks';

interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BIPEvent | null = null;
if (typeof window !== 'undefined') window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; });

export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Shows how to install the app on this device. `always` keeps it visible (Settings). */
export function InstallCard({ always = false }: { always?: boolean }) {
  const [dismissed, setDismissed] = useLocalState('lm.installDismissed', false);
  const [canPrompt, setCanPrompt] = useState(!!deferred);
  const [installed, setInstalled] = useState(isStandalone());
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); deferred = e as BIPEvent; setCanPrompt(true); };
    const done = () => { setInstalled(true); deferred = null; };
    window.addEventListener('beforeinstallprompt', h); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', h); window.removeEventListener('appinstalled', done); };
  }, []);
  if (installed) return always ? <p className="text-sm text-muted">The app is installed on this device.</p> : null;
  if (dismissed && !always) return null;
  const install = async () => { if (!deferred) return; await deferred.prompt(); const r = await deferred.userChoice; if (r.outcome === 'accepted') setInstalled(true); deferred = null; setCanPrompt(false); };

  return (
    <div className="card p-4 flex gap-4 items-start relative">
      <img src="icons/icon-192.png" alt="" className="w-12 h-12 rounded-xl shrink-0" />
      <div className="flex-1 text-sm">
        <div className="font-medium">Install The Limitless Mind</div>
        {canPrompt ? (
          <><p className="text-muted mt-0.5">Add it to your home screen. It opens full screen and works offline.</p><Button size="sm" className="mt-3" onClick={install}><Download className="w-4 h-4" />Install app</Button></>
        ) : isIOS() ? (
          <p className="text-muted mt-1 leading-relaxed">In Safari, tap <Share className="w-4 h-4 inline -mt-0.5 text-gold" /> <b className="text-ink">Share</b>, then <PlusSquare className="w-4 h-4 inline -mt-0.5 text-gold" /> <b className="text-ink">Add to Home Screen</b>.</p>
        ) : (
          <p className="text-muted mt-1">Android (Chrome): tap <b className="text-ink">⋮</b> then <b className="text-ink">Install app</b> or <b className="text-ink">Add to Home screen</b>. Desktop: use the install icon in the address bar.</p>
        )}
      </div>
      {!always && <button onClick={() => setDismissed(true)} className="p-1 text-muted hover:text-ink" aria-label="Dismiss"><X className="w-4 h-4" /></button>}
    </div>
  );
}
