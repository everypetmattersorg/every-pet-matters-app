import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { MapPin, Navigation, X } from 'lucide-react';
import { loadGoogleMaps } from '@/lib/googleMaps';

export default function MapSearch({ mapFilter = {}, onMapFilterChange }) {
  const mapRef = useRef(null);
  const mapObjRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!mapRef.current) return;
    loadGoogleMaps().then((google) => {
      const defaultCenter = mapFilter?.center || { lat: 39.8283, lng: -98.5795 };
      const map = new google.maps.Map(mapRef.current, {
        center: defaultCenter,
        zoom: mapFilter?.center ? 10 : 4,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      mapObjRef.current = map;

      map.addListener('click', (e) => {
        onMapFilterChange({
          ...mapFilter,
          center: { lat: e.latLng.lat(), lng: e.latLng.lng() },
          active: true,
        });
      });

      if (mapFilter?.center) placeOverlay(google, map, mapFilter.center, mapFilter.radiusMiles || 10);
    });
  }, []);

  const placeOverlay = (google, map, center, miles) => {
    markerRef.current?.setMap(null);
    circleRef.current?.setMap(null);
    markerRef.current = new google.maps.Marker({ position: center, map });
    circleRef.current = new google.maps.Circle({
      center,
      radius: miles * 1609.34,
      map,
      strokeColor: '#f43f5e',
      strokeOpacity: 0.8,
      strokeWeight: 2,
      fillColor: '#f43f5e',
      fillOpacity: 0.08,
    });
  };

  useEffect(() => {
    const google = window.google;
    if (!google || !mapObjRef.current) return;
    if (mapFilter?.center) {
      placeOverlay(google, mapObjRef.current, mapFilter.center, mapFilter.radiusMiles || 10);
      mapObjRef.current.panTo(mapFilter.center);
    } else {
      markerRef.current?.setMap(null);
      circleRef.current?.setMap(null);
    }
  }, [mapFilter?.center, mapFilter?.radiusMiles]);

  const handleUseMyLocation = () => {
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onMapFilterChange({
          ...mapFilter,
          center: { lat: pos.coords.latitude, lng: pos.coords.longitude },
          active: true,
        });
        setLocating(false);
      },
      () => setLocating(false)
    );
  };

  const handleClear = () => {
    onMapFilterChange({ center: null, radiusMiles: 10, active: false });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 text-slate-600">
          <MapPin className="w-4 h-4 text-rose-500" />
          <span className="text-sm font-medium">
            {mapFilter.active
              ? `Searching within ${mapFilter.radiusMiles} mile${mapFilter.radiusMiles !== 1 ? 's' : ''} of selected point`
              : 'Click on the map to set a search location'}
          </span>
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={handleUseMyLocation} disabled={locating} className="rounded-lg text-xs h-8">
            <Navigation className="w-3 h-3 mr-1" />
            {locating ? 'Locating...' : 'Use My Location'}
          </Button>
          {mapFilter.active && (
            <Button type="button" size="sm" variant="ghost" onClick={handleClear} className="rounded-lg text-xs h-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50">
              <X className="w-3 h-3 mr-1" /> Clear
            </Button>
          )}
        </div>
      </div>

      <div ref={mapRef} className="rounded-xl overflow-hidden border border-slate-200 shadow-sm" style={{ height: 320 }} />

      {mapFilter.active && (
        <div className="space-y-2 px-1">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-600 font-medium">Search Radius</span>
            <span className="font-semibold text-rose-600">{mapFilter.radiusMiles} miles</span>
          </div>
          <Slider
            min={1} max={100} step={1}
            value={[mapFilter.radiusMiles]}
            onValueChange={([val]) => onMapFilterChange({ ...mapFilter, radiusMiles: val })}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-slate-400">
            <span>1 mi</span><span>50 mi</span><span>100 mi</span>
          </div>
        </div>
      )}
    </div>
  );
}
