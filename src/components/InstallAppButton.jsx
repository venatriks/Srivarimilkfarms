import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

const isIos = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent)
  || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);

// "Install app" button. On Android and desktop Chrome or Edge it opens the
// browser's install prompt; on iPhone it explains Share > Add to Home Screen.
// Hidden once the site is already running as the installed app.
export default function InstallAppButton({ className = '' }) {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => isStandalone());
  const [showIosHelp, setShowIosHelp] = useState(false);
  const ios = isIos();

  useEffect(() => {
    const onPrompt = e => { e.preventDefault(); setPrompt(e); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || (!prompt && !ios)) return null;

  const install = async () => {
    if (ios) { setShowIosHelp(v => !v); return; }
    prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    setPrompt(null);
    if (choice?.outcome === 'accepted') setInstalled(true);
  };

  return (
    <div className={className}>
      <button type="button" onClick={install}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#DFB33F] text-[#042B1B] text-sm font-bold shadow-sm hover:bg-[#e8c35c]">
        <Smartphone className="w-4 h-4" aria-hidden="true" />
        Install the Srivari app
      </button>
      {ios && showIosHelp && (
        <p className="mt-2 text-xs text-emerald-100">
          On iPhone: tap the Share button in Safari, then choose <strong>Add to Home Screen</strong>.
        </p>
      )}
    </div>
  );
}
