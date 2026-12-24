import { createRoot } from 'react-dom/client';
import { PurchaseFlow } from './PurchaseFlow';

createRoot(document.getElementById('purchase-root')!).render(
  <PurchaseFlow
    config={{
      mode: 'live',
      apiBase: 'https://macmix-dodo-webhook-production.macmix.workers.dev/v1/purchase/',
      checkoutHost: 'checkout.dodopayments.com',
      appScheme: 'macmix',
      storageKey: 'macmix.checkout.live.v1',
      homeURL: '/',
    }}
  />,
);
