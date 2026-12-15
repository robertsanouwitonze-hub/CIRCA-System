import { Alert } from './ui';

// Development-only helper. On the Vite dev server the API sends mail to the bundled
// Mailpit catcher (proxied at /mailpit) instead of a real provider, so a message
// never reaches the recipient's inbox. Real SMTP credentials replace it in any
// configured deployment. Renders nothing in a production build.
export default function DevMailHint() {
  if (!import.meta.env.DEV) return null;
  return (
    <Alert tone="warning" title="Development mailbox" className="mt-3">
      This environment captures outgoing email locally instead of delivering it.{' '}
      <a href="/mailpit" target="_blank" rel="noreferrer" className="font-semibold underline">
        Open the captured messages
      </a>
      .
    </Alert>
  );
}
