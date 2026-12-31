import { getLostFound } from '@/lib/lostFound';
import MessageReporter from '@/components/pets/MessageReporter';
import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { base44 } from '@/api/supabaseClient';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ArrowLeft, MapPin, Calendar, Mail, Phone, User,
  CheckCircle2, Tag, Heart, Share2, AlertCircle, ExternalLink, Copy
} from 'lucide-react';
import { format } from 'date-fns';
import PetPillTags from '@/components/pets/PetPillTags';
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from 'sonner';
import { loadGoogleMaps } from '@/lib/googleMaps';

const petTypeIcons = { dog: '🐕', cat: '🐱', bird: '🐦', rabbit: '🐰', other: '🐾' };

const lostFoundColors = {
  lost: 'bg-rose-100 text-rose-700 border-rose-200',
  found: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  reunited: 'bg-violet-100 text-violet-700 border-violet-200',
};

function PetLocationMap({ lat, lng, label, location }) {
  const ref = useRef(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    if (!ref.current || !lat || !lng) return;
    setMapError(false);
    loadGoogleMaps().then((google) => {
      const parsedLat = parseFloat(lat);
      const parsedLng = parseFloat(lng);
      const map = new google.maps.Map(ref.current, {
        center: { lat: parsedLat, lng: parsedLng },
        zoom: 14,
        scrollwheel: false,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      const marker = new google.maps.Marker({ position: { lat: parsedLat, lng: parsedLng }, map });
      const iw = new google.maps.InfoWindow({
        content: `<div style="font-family:sans-serif;font-size:13px">${label}${location ? `<br/><span style="color:#666">${location}</span>` : ''}</div>`,
      });
      marker.addListener('click', () => iw.open(map, marker));
    }).catch(() => setMapError(true));
  }, [lat, lng]);

  if (mapError) {
    const query = encodeURIComponent(location || label || `${lat},${lng}`);
    return (
      <div className="h-32 flex items-center justify-center bg-slate-50">
        <a href={`https://maps.google.com/?q=${query}`} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-2 text-sm text-primary hover:underline">
          <MapPin className="w-4 h-4" /> View on Google Maps
        </a>
      </div>
    );
  }

  return <div ref={ref} className="h-64 w-full" />;
}

export default function PetDetails() {
  const navigate = useNavigate();
  const petId = new URLSearchParams(window.location.search).get('id');
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [isFavorited, setIsFavorited] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => setUser(null));
  }, []);

  const { data: pet, isLoading } = useQuery({
    queryKey: ['pet', petId],
    queryFn: async () => {
      const pets = await base44.entities.Pet.filter({ id: petId });
      return pets[0] || getLostFound(petId);
    },
    enabled: !!petId
  });

  const { data: rescue } = useQuery({
    queryKey: ['rescue-for-pet', pet?.rescue_name || pet?.source],
    queryFn: async () => {
      const results = await base44.entities.Rescue.filter({ name: pet.rescue_name || pet.source });
      return results[0] || null;
    },
    enabled: !!(pet?.rescue_name || pet?.source) && !pet?.is_lost_found
  });

  // Determine pet type: shelter pets have shelter_status, lost/found have status
  const isAdoptable = !!pet?.shelter_status && !pet?.status;
  const petType = isAdoptable ? 'adoptable' : 'lost_found';

  useEffect(() => {
    if (!user || !pet) return;
    base44.entities.Favorite.filter({ user_email: user.email, pet_id: petId, pet_type: petType })
      .then(favs => setIsFavorited(favs.length > 0))
      .catch(() => setIsFavorited(false));
  }, [user, pet, petId, petType]);

  const favoriteMutation = useMutation({
    mutationFn: async () => {
      if (isFavorited) {
        const favs = await base44.entities.Favorite.filter({ user_email: user.email, pet_id: petId, pet_type: petType });
        if (favs.length > 0) await base44.entities.Favorite.delete(favs[0].id);
      } else {
        await base44.entities.Favorite.create({ user_email: user.email, pet_id: petId, pet_type: petType });
      }
    },
    onSuccess: () => {
      setIsFavorited(prev => !prev);
      toast.success(isFavorited ? 'Removed from favorites' : 'Added to favorites!');
    }
  });

  const handleShare = () => {
    navigator.share?.({
      title: pet.name || 'Pet details',
      text: pet.description || pet.bio,
      url: window.location.href
    }).catch(() => {
      navigator.clipboard.writeText(window.location.href);
      toast.success('Link copied to clipboard!');
    });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-80 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!pet) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-6xl mb-4">🐾</div>
          <h1 className="text-2xl font-bold text-slate-700 mb-2">Pet not found</h1>
          <Link to={createPageUrl('Home')}><Button>Back to listings</Button></Link>
        </div>
      </div>
    );
  }

  // Resolved display values
  const displayLocation = pet.rescue_address
    || pet.location
    || (pet.rescue_city ? [pet.rescue_city, pet.rescue_state].filter(Boolean).join(', ') : null)
    || rescue?.address
    || (rescue?.city ? [rescue.city, rescue.state, rescue.zip].filter(Boolean).join(', ') : null);
  const displayLat = pet.latitude || pet._lat || (rescue?.latitude ? parseFloat(rescue.latitude) : null);
  const displayLng = pet.longitude || pet._lng || (rescue?.longitude ? parseFloat(rescue.longitude) : null);
  const contactName = pet.contact_name || (isAdoptable ? rescue?.name : null);
  const contactEmail = pet.contact_email || rescue?.email;
  const contactPhone = pet.contact_phone || rescue?.phone;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      {/* Nav bar */}
      <div className="border-b bg-white">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="gap-1 text-slate-600">
            <ArrowLeft className="w-4 h-4" /> Go back
          </Button>
          <span className="text-slate-300">|</span>
          {isAdoptable && (pet.rescue_name || rescue?.name) ? (
            <Link
              to={rescue?.email
                ? `${createPageUrl('RescueProfile')}?email=${encodeURIComponent(rescue.email)}`
                : `${createPageUrl('RescueProfile')}?name=${encodeURIComponent(pet.rescue_name || rescue.name)}`}
              className="text-sm text-primary hover:underline"
            >
              {pet.rescue_name || rescue?.name}
            </Link>
          ) : (
            <span className="text-sm text-slate-500">
              {pet.status === 'lost' ? 'Lost Pet' : pet.status === 'found' ? 'Found Pet' : 'Shelter Pet'}
            </span>
          )}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">

          {/* ── Main column ── */}
          <div className="lg:col-span-3 space-y-6">

            {/* Photo */}
            <Card className="overflow-hidden border-0 shadow-xl">
              <div className="aspect-square bg-slate-100 relative">
                {pet.photo_url ? (
                  <img src={pet.photo_url} alt={pet.name || 'Pet'} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-9xl">
                    {petTypeIcons[pet.pet_type] || '🐾'}
                  </div>
                )}
                <PetPillTags pet={pet} source="pet" />
                <div className="absolute top-4 left-4">
                  {isAdoptable ? (
                    <Badge className="bg-orange-500 text-white border-0 font-semibold px-4 py-2 text-sm uppercase tracking-wide pointer-events-none">
                      {pet.shelter_status}
                    </Badge>
                  ) : (
                    <Badge className={`${lostFoundColors[pet.status] || ''} border font-semibold px-4 py-2 text-sm uppercase tracking-wide`}>
                      {pet.status}
                    </Badge>
                  )}
                </div>
              </div>
            </Card>

            {pet.video_url && (
              <Card className="overflow-hidden border-0 shadow-xl">
                <video src={pet.video_url} controls className="w-full max-h-72 bg-black" />
              </Card>
            )}

            {/* Core details */}
            <Card className="border-0 shadow-lg">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-2xl md:text-3xl font-bold text-slate-800">
                      {pet.name || `${(pet.pet_type || 'pet').charAt(0).toUpperCase() + (pet.pet_type || 'pet').slice(1)}`}
                    </CardTitle>
                    <p className="text-slate-500 mt-1 capitalize">
                      {[pet.breed || pet.pet_type, pet.color, pet.size, pet.gender].filter(Boolean).join(' • ')}
                    </p>
                  </div>
                  <span className="text-5xl">{petTypeIcons[pet.pet_type] || '🐾'}</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">

                {/* Location + date row */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="flex items-center gap-3 p-4 bg-slate-50 rounded-xl">
                    <MapPin className="w-5 h-5 text-slate-400 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wide">Location</p>
                      <p className="font-medium text-slate-700">{displayLocation || 'Not specified'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-4 bg-slate-50 rounded-xl">
                    <Calendar className="w-5 h-5 text-slate-400 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-400 uppercase tracking-wide">
                        {pet.status === 'lost' ? 'Lost On' : isAdoptable ? 'Listed On' : 'Found On'}
                      </p>
                      <p className="font-medium text-slate-700">
                        {(pet.date_lost_found || pet.created_date)
                          ? format(new Date(pet.date_lost_found || pet.created_date), 'MMMM d, yyyy')
                          : 'Not available'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Description / bio */}
                {(pet.description || pet.bio) && (
                  <div>
                    <h3 className="font-semibold text-slate-800 mb-2">
                      {isAdoptable ? `About ${pet.name || 'this pet'}` : 'Description'}
                    </h3>
                    <p className="text-slate-600 leading-relaxed">{pet.description || pet.bio}</p>
                  </div>
                )}

                {/* ── Shelter pet traits ── */}
                {isAdoptable && (
                  <div className="flex flex-wrap gap-2">
                    {pet.vaccinated && <Badge variant="outline" className="text-emerald-700 border-emerald-200">✓ Vaccinated</Badge>}
                    {pet.spayed_neutered && <Badge variant="outline" className="text-emerald-700 border-emerald-200">✓ Spayed/Neutered</Badge>}
                    {pet.house_trained && <Badge variant="outline" className="text-emerald-700 border-emerald-200">✓ House Trained</Badge>}
                    {pet.kid_friendly === 'yes' && <Badge variant="outline">Good with kids</Badge>}
                    {pet.dog_friendly === 'yes' && <Badge variant="outline">Good with dogs</Badge>}
                    {pet.cat_friendly === 'yes' && <Badge variant="outline">Good with cats</Badge>}
                    {pet.special_needs && (
                      <Badge variant="outline" className="text-amber-700 border-amber-200">
                        <AlertCircle className="w-3 h-3 mr-1" /> Special needs
                      </Badge>
                    )}
                  </div>
                )}

                {/* ── Lost/found specific ── */}
                {!isAdoptable && (
                  <>
                    <div className="flex flex-wrap gap-3">
                      {pet.has_collar && (
                        <Badge variant="outline" className="px-3 py-1.5">
                          <Tag className="w-3 h-3 mr-1" /> Has Collar/Tags
                        </Badge>
                      )}
                      {pet.is_microchipped && (
                        <Badge variant="outline" className="px-3 py-1.5">
                          <CheckCircle2 className="w-3 h-3 mr-1" /> Microchipped
                        </Badge>
                      )}
                    </div>
                    {pet.special_notes && (
                      <div className="p-4 bg-amber-50 rounded-xl border border-amber-100">
                        <h3 className="font-semibold text-amber-800 mb-1">Special Notes</h3>
                        <p className="text-amber-700">{pet.special_notes}</p>
                      </div>
                    )}
                  </>
                )}

                {/* Special needs detail (shelter) */}
                {isAdoptable && pet.special_needs && (
                  <div className="p-4 bg-amber-50 rounded-xl border border-amber-100">
                    <h3 className="font-semibold text-amber-800 mb-1">Special Needs</h3>
                    <p className="text-amber-700">{pet.special_needs}</p>
                  </div>
                )}

              </CardContent>
            </Card>

            {/* Map / location fallback */}
            {!displayLat && displayLocation && (
              <Card className="border-0 shadow-lg">
                <CardContent className="p-5 flex items-center gap-3">
                  <div className="p-2 bg-slate-100 rounded-lg shrink-0">
                    <MapPin className="w-5 h-5 text-slate-500" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 uppercase tracking-wide mb-0.5">
                      {isAdoptable ? 'Shelter location' : pet.status === 'lost' ? 'Last known location' : 'Found location'}
                    </p>
                    <p className="font-medium text-slate-700">{displayLocation}</p>
                    <a href={`https://maps.google.com/?q=${encodeURIComponent(displayLocation)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline mt-0.5 inline-block">
                      View on Google Maps →
                    </a>
                  </div>
                </CardContent>
              </Card>
            )}

            {displayLat && displayLng && (
              <Card className="border-0 shadow-lg overflow-hidden">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-rose-500" />
                    {pet.status === 'lost' ? 'Last Known Location' : isAdoptable ? 'Shelter Location' : 'Found Location'}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <PetLocationMap
                    lat={displayLat}
                    lng={displayLng}
                    label={isAdoptable ? (rescue?.name || pet.rescue_name || 'Shelter') : pet.status === 'lost' ? 'Last seen here' : 'Found here'}
                    location={displayLocation}
                  />
                </CardContent>
              </Card>
            )}
          </div>

          {/* ── Sidebar ── */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="border-0 shadow-lg sticky top-6">
              <CardHeader className="bg-gradient-to-r from-slate-800 to-slate-900 text-white rounded-t-xl">
                <CardTitle className="text-lg">
                  {isAdoptable ? 'Adopt this pet' : 'Contact Information'}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                {pet.is_lost_found && <MessageReporter key={user?.id || 'visitor'} pet={pet} user={user} />}

                {contactName && (
                  <Link
                    to={contactEmail
                      ? `${createPageUrl('RescueProfile')}?email=${encodeURIComponent(contactEmail)}`
                      : `${createPageUrl('RescueProfile')}?name=${encodeURIComponent(contactName)}`}
                    className="flex items-center gap-3 hover:bg-slate-50 rounded-xl p-1 -mx-1 transition-colors"
                  >
                    <div className="p-2 bg-slate-100 rounded-lg">
                      <User className="w-5 h-5 text-slate-600" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Contact</p>
                      <p className="font-semibold text-primary hover:underline">{contactName}</p>
                    </div>
                  </Link>
                )}

                {contactEmail && (
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                    <div className="p-2 bg-blue-100 rounded-lg shrink-0">
                      <Mail className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-400">Email</p>
                      <a href={`mailto:${contactEmail}`} className="font-semibold text-primary hover:underline break-all text-sm">
                        {contactEmail}
                      </a>
                    </div>
                    <button
                      onClick={() => { navigator.clipboard.writeText(contactEmail); toast.success('Email copied!'); }}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-slate-600 shrink-0"
                      title="Copy email"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {contactPhone && (
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                    <div className="p-2 bg-green-100 rounded-lg shrink-0">
                      <Phone className="w-5 h-5 text-green-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-400">Phone</p>
                      <a href={`tel:${contactPhone}`} className="font-semibold text-slate-800 hover:underline text-sm">
                        {contactPhone}
                      </a>
                    </div>
                    <button
                      onClick={() => { navigator.clipboard.writeText(contactPhone); toast.success('Phone copied!'); }}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-slate-600 shrink-0"
                      title="Copy phone"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {!pet.is_lost_found && !contactName && !contactEmail && !contactPhone && (
                  <p className="text-sm text-slate-400 italic">No contact info on file</p>
                )}

                {/* Shelter website link */}
                {isAdoptable && rescue?.website && (
                  <a href={rescue.website} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                    <div className="p-2 bg-purple-100 rounded-lg">
                      <ExternalLink className="w-5 h-5 text-purple-600" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Website</p>
                      <p className="font-semibold text-slate-800 truncate">{rescue.website.replace(/^https?:\/\//, '')}</p>
                    </div>
                  </a>
                )}

                {/* Original listing link */}
                {pet.url && (
                  <a href={pet.url} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                    <div className="p-2 bg-orange-100 rounded-lg">
                      <ExternalLink className="w-5 h-5 text-orange-600" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">View original listing</p>
                      <p className="font-semibold text-slate-800">{pet.rescue_name || 'Shelter site'}</p>
                    </div>
                  </a>
                )}

                {/* Actions */}
                <div className="pt-2 grid grid-cols-2 gap-2">
                  <div className="relative">
                    <Button onClick={() => setShowShareMenu(!showShareMenu)} variant="outline" className="h-12 rounded-xl w-full gap-1">
                      <Share2 className="w-4 h-4" /> Share
                    </Button>
                    {showShareMenu && (
                      <div className="absolute top-full left-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg p-2 z-50 w-52">
                        <button onClick={handleShare} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">Share link</button>
                        <button onClick={() => { navigator.clipboard.writeText(window.location.href); toast.success('Copied!'); setShowShareMenu(false); }} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">Copy link</button>
                        {pet.social_media_graphics?.instagram && (
                          <a href={pet.social_media_graphics.instagram} download="instagram-graphic.png" className="block w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">📷 Instagram graphic</a>
                        )}
                        {pet.social_media_graphics?.facebook && (
                          <a href={pet.social_media_graphics.facebook} download="facebook-graphic.png" className="block w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">📘 Facebook graphic</a>
                        )}
                      </div>
                    )}
                  </div>

                  {user && (
                    <Button
                      onClick={() => favoriteMutation.mutate()}
                      disabled={favoriteMutation.isPending}
                      variant={isFavorited ? "default" : "outline"}
                      className={`h-12 rounded-xl gap-1 ${isFavorited ? 'bg-primary hover:bg-primary/90 text-white' : ''}`}
                    >
                      <Heart className={`w-4 h-4 ${isFavorited ? 'fill-current' : ''}`} />
                      {isFavorited ? 'Saved' : 'Save'}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

        </div>
      </div>
    </div>
  );
}
