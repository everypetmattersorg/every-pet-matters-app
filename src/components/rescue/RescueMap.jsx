import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps } from '@/lib/googleMaps';

export default function RescueMap({ latitude, longitude, rescueName, address }) {
  const mapRef = useRef(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!latitude || !longitude) return;
    loadGoogleMaps()
      .then(google => {
        const map = new google.maps.Map(mapRef.current, {
          center: { lat: latitude, lng: longitude },
          zoom: 15,
          disableDefaultUI: true,
          zoomControl: true,
        });
        new google.maps.Marker({
          position: { lat: latitude, lng: longitude },
          map,
          title: rescueName || '',
        });
      })
      .catch(() => setError(true));
  }, [latitude, longitude, rescueName]);

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

  if (!latitude || !longitude) {
    return (
      <div className="w-full h-80 bg-slate-100 rounded-2xl flex items-center justify-center">
        <p className="text-slate-500">Location not available</p>
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      <div ref={mapRef} style={{ height: '320px', width: '100%' }} />
      {error && (
        <div className="absolute inset-0 bg-slate-100 flex items-center justify-center rounded-2xl">
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-sm">
            View on Google Maps →
          </a>
        </div>
      )}
      <div className="bg-white px-4 py-2 text-sm text-slate-500 flex justify-end">
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
          Open in Google Maps →
        </a>
      </div>
    </div>
  );
}
