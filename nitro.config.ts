// Static assets with long browser caching; never cache navigation HTML or API responses.
const staticAssetCache = { headers: { "cache-control": "public, max-age=2592000" } };
export default {
  routeRules: {
    "/fonts/**": staticAssetCache,
    "/landing-slider/**": staticAssetCache,
    "/templates/**": staticAssetCache,
    "/examples/**": staticAssetCache,
  },
};
