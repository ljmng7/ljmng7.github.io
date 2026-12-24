import { createRoot } from 'react-dom/client';
import { PurchaseFlow } from './PurchaseFlow';

// Local Test Mode only; the browser pays on Dodo's hosted checkout, never an iframe.
createRoot(document.getElementById('purchase-root')!).render(
  <PurchaseFlow
    config={{
      mode: 'test',
      apiBase: 'https://macmix-dodo-webhook-test.macmix.workers.dev/test/purchase/',
      checkoutHost: 'test.checkout.dodopayments.com',
      appScheme: 'macmix-debug',
      storageKey: 'macmix.checkout.test.v3',
    }}
  />,
);
