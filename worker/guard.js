// A tiny worker that only holds the PIN lock's Guard class. The site (a Pages project) is bound to it as GUARD.
export { Guard } from '../lib/pin.mjs';

export default { fetch: () => new Response('Not found', { status: 404 }) };
