import { createApp } from './app';
import { testIdentity } from './test-identity';

// The Worker of a developer's machine and of the tests (cloudflare.config.ts). Never deployed.
export default createApp(testIdentity);
