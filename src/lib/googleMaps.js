// Loads the Google Maps JS SDK once and returns the google object.
// All map components should call loadGoogleMaps() before using window.google.

let _loadPromise = null;

export function loadGoogleMaps() {
  if (_loadPromise) return _loadPromise;

  _loadPromise = (async () => {
    if (window.google?.maps?.Map) return window.google;

    const res = await fetch('/api/maps-config');
    if (!res.ok) throw new Error('Could not load Maps config');
    const { key } = await res.json();

    await new Promise((resolve, reject) => {
      const callbackName = '__googleMapsReady_' + Date.now();
      window[callbackName] = () => {
        delete window[callbackName];
        resolve();
      };
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=places&loading=async&callback=${callbackName}`;
      script.async = true;
      script.onerror = () => {
        delete window[callbackName];
        reject(new Error('Failed to load Google Maps script'));
      };
      document.head.appendChild(script);
    });

    return window.google;
  })();

  // Clear cached promise on failure so next attempt retries
  _loadPromise.catch(() => { _loadPromise = null; });

  return _loadPromise;
}
