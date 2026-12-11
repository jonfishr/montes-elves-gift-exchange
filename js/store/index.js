// Picks the data store: Firebase when configured, otherwise the in-browser demo.
// Add ?demo to the URL to force demo mode even when Firebase is configured.
import { firebaseConfig } from '../config.js';

export async function createStore() {
  const forceDemo = new URLSearchParams(location.search).has('demo');
  if (firebaseConfig && !forceDemo) {
    const { createFirebaseStore } = await import('./firebase.js');
    return createFirebaseStore(firebaseConfig);
  }
  const { createDemoStore } = await import('./demo.js');
  return createDemoStore();
}
