import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Navigation } from 'lucide-react';
import { loadGoogleMaps } from '@/lib/googleMaps';

export default function AlertMapPicker({ lat, lng, radiusMiles, onLocationChange }) {
  const mapRef = useRef(null);
  const mapObjRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!mapRef.current) return;
    loadGoogleMaps().then((google) => {
      const center = lat && lng ? { lat, lng } : { lat: 39.8283, lng: -98.5795 };
      const map = new google.maps.Map(mapRef.current, {
        center,
        zoom: lat && lng ? 9 : 4,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      mapObjRef.current = map;

      map.addListener('click', (e) => {
        onLocationChange(e.latLng.lat(), e.latLng.lng());
      });

      if (lat && lng) placeMarker(google, map, lat, lng, radiusMiles);
    });
  }, []);

  const placeMarker = (google, map, latitude, longitude, miles) => {
    markerRef.current?.setMap(null);
    circleRef.current?.setMap(null);

    markerRef.current = new google.maps.Marker({
      position: { lat: latitude, lng: longitude },
      map,
    });
    circleRef.current = new google.maps.Circle({
      center: { lat: latitude, lng: longitude },
      radius: miles * 1609.34,
      map,
      strokeColor: '#8b5cf6',
      strokeOpacity: 0.8,
      strokeWeight: 2,
      fillColor: '#8b5cf6',
      fillOpacity: 0.08,
    });
  };

  useEffect(() => {
    const google = window.google;
    if (!google || !mapObjRef.current) return;
    if (lat && lng) {
      placeMarker(google, mapObjRef.current, lat, lng, radiusMiles);
      mapObjRef.current.panTo({ lat, lng });
    }
  }, [lat, lng, radiusMiles]);

  const handleUseMyLocation = () => {
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLocationChange(pos.coords.latitude, pos.coords.longitude);
        setLocating(false);
      },
      () => setLocating(false)
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {lat && lng ? '📍 Location set' : 'Click the map to set your alert location'}
        </p>
        <Button type="button" size="sm" variant="outline" onClick={handleUseMyLocation} disabled={locating} className="rounded-lg text-xs h-8">
          <Navigation className="w-3 h-3 mr-1" />
          {locating ? 'Locating...' : 'Use My Location'}
        </Button>
      </div>
      <div ref={mapRef} className="rounded-xl overflow-hidden border border-slate-200" style={{ height: 260 }} />
    </div>
  );
}
