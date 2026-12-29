import { useState, useEffect } from 'react';

export default function RescueMap({ latitude, longitude, rescueName, address }) {
  const [apiKey, setApiKey] = useState(null);

  useEffect(() => {
    fetch('/api/maps-config')
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data?.key) setApiKey(data.key); })
      .catch(() => {});
  }, []);

  if (!latitude || !longitude) {
    return (
      <div className="w-full h-80 bg-slate-100 rounded-2xl flex items-center justify-center">
        <p className="text-slate-500">Location not available</p>
      </div>
    );
  }

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

  if (!apiKey) {
    return (
      <div className="w-full h-80 bg-slate-100 rounded-2xl flex items-center justify-center">
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-sm">
          View on Google Maps →
        </a>
      </div>
    );
  }

  const query = encodeURIComponent(address || `${latitude},${longitude}`);
  const embedSrc = `https://www.google.com/maps/embed/v1/place?key=${apiKey}&q=${query}&zoom=15`;

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      <iframe
        title={rescueName ? `Map showing location of ${rescueName}` : 'Location map'}
        src={embedSrc}
        width="100%"
        height="320"
        style={{ border: 0 }}
        allowFullScreen
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
      <div className="bg-white px-4 py-2 text-sm text-slate-500 flex justify-end">
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
          Open in Google Maps →
        </a>
      </div>
    </div>
  );
}
