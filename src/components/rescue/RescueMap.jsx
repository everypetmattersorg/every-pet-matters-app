import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps } from '@/lib/googleMaps';

export default function RescueMap({ latitude, longitude, rescueName, address }) {
  const mapRef = useRef(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!latitude || !longitude || !mapRef.current) return;
    loadGoogleMaps().then((google) => {
      const map = new google.maps.Map(mapRef.current, {
        center: { lat: parseFloat(latitude), lng: parseFloat(longitude) },
        zoom: 15,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      const marker = new google.maps.Marker({
        position: { lat: parseFloat(latitude), lng: parseFloat(longitude) },
        map,
        title: rescueName,
      });
      if (rescueName || address) {
        const iw = new google.maps.InfoWindow({
          content: `<div style="font-family:sans-serif"><strong>${rescueName || ''}</strong>${address ? `<br/><span style="color:#666;font-size:12px">${address}</span>` : ''}</div>`,
        });
        marker.addListener('click', () => iw.open(map, marker));
      }
    }).catch(() => setError(true));
  }, [latitude, longitude, rescueName, address]);

  if (!latitude || !longitude) {
    return (
      <div className="w-full h-80 bg-slate-100 rounded-2xl flex items-center justify-center">
        <p className="text-slate-500">Location not available</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full h-80 bg-slate-100 rounded-2xl flex items-center justify-center">
        <p className="text-slate-500">Map unavailable</p>
      </div>
    );
  }

  return <div ref={mapRef} className="w-full h-80 rounded-2xl overflow-hidden border border-slate-200" />;
}
