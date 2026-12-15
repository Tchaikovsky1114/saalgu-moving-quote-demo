const file = process.argv[2];
const demo = 'https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev';
if (process.env.DEMO_URL !== demo || !['public-e2e.mjs', 'location-live.test.mjs'].includes(file)) {
  throw Error('Set DEMO_URL to the independent demo origin to opt in. For local checks use npm run verify.');
}
await import('../tests/' + file);
