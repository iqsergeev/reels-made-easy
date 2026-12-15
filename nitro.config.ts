// Only versioned screenshots and fonts: never cache navigation HTML or API responses.
const landingAssetCache = { headers: { "cache-control": "public, max-age=2592000" } };
export default {
  routeRules: {
    "/fonts/**": landingAssetCache,
    "/landing-slider/**": landingAssetCache,
  },
};
