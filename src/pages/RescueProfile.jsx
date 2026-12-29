import { useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { base44 } from '@/api/supabaseClient';
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Mail, Phone, Globe, MapPin, Heart, ArrowLeft, Users, Calendar, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import PetCard from "@/components/pets/PetCard";
import { Skeleton } from "@/components/ui/skeleton";
import VolunteerModal from "@/components/rescue/VolunteerModal";
import RescueMap from "@/components/rescue/RescueMap";
import EventCard from "@/components/rescue/EventCard";
import RescueGallery from "@/components/rescue/RescueGallery";

export default function RescueProfile() {
  const [searchParams] = useSearchParams();
  const rescueEmail = searchParams.get("email");
  const rescueName = searchParams.get("name");
  const [showVolunteerModal, setShowVolunteerModal] = useState(false);
  const [petSearchQuery, setPetSearchQuery] = useState("");
  const [petFilters, setPetFilters] = useState({
    species: [],
    specialNeeds: false,
    availableForFoster: false,
  });

  // When only a name is provided, look up the rescue record first to get its email
  const { data: rescueByName = null } = useQuery({
    queryKey: ["rescueByName", rescueName],
    queryFn: () => base44.entities.Rescue.filter({ name: rescueName }, "-updated_date", 1).then(r => r[0] || null),
    enabled: !rescueEmail && !!rescueName,
  });

  const resolvedEmail = rescueEmail || rescueByName?.email;

  const { data: rescue = null, isLoading: rescueLoading } = useQuery({
    queryKey: ["rescue", resolvedEmail, rescueName],
    queryFn: () => resolvedEmail
      ? base44.entities.Rescue.filter({ email: resolvedEmail }, "-updated_date", 1).then(r => r[0] || null)
      : rescueByName || null,
    enabled: !!resolvedEmail || !!rescueByName,
  });

  const resolvedName = rescue?.name || rescueName;

  const { data: pets = [], isLoading: petsLoading } = useQuery({
    queryKey: ["rescuePets", resolvedName],
    queryFn: () => base44.entities.Pet.filter({ rescue_name: resolvedName }, "-created_date", 200),
    enabled: !!resolvedName,
  });

  const isLoading = rescueLoading || (!rescue && (!!resolvedEmail || !!rescueName));

  const { data: events = [] } = useQuery({
    queryKey: ["rescueEvents", resolvedEmail],
    queryFn: () => base44.entities.RescueEvent.filter({ rescue_email: resolvedEmail }, "-event_date", 10),
    enabled: !!resolvedEmail,
  });

  // Filter adoptable pets
  const filteredPets = pets.filter(pet => {
    const searchMatch = 
      !petSearchQuery || 
      pet.name?.toLowerCase().includes(petSearchQuery.toLowerCase()) ||
      pet.breed?.toLowerCase().includes(petSearchQuery.toLowerCase()) ||
      pet.description?.toLowerCase().includes(petSearchQuery.toLowerCase());
    
    const speciesMatch = 
      petFilters.species.length === 0 || 
      petFilters.species.includes(pet.pet_type);
    
    const specialNeedsMatch = 
      !petFilters.specialNeeds || 
      pet.special_needs;
    
    const fosterMatch = 
      !petFilters.availableForFoster || 
      pet.foster_url;

    return searchMatch && speciesMatch && specialNeedsMatch && fosterMatch;
  });

  if (!rescueEmail && !rescueName) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-800 mb-2">Rescue not found</h1>
          <Link to={createPageUrl("Adopt")}>
            <Button className="mt-4">Back to Adoptable Pets</Button>
          </Link>
        </div>
      </div>
    );
  }

  const rescueData = rescue;

  return (
    <div className="min-h-screen" style={{ background: '#FAF5F0' }}>
      {/* Header */}
      <div className="bg-white border-b border-slate-100 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <Link to={createPageUrl("Adopt")}>
            <Button variant="ghost" className="mb-4">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Adoptable Pets
            </Button>
          </Link>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-12">
        {isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        ) : rescueData ? (
          <>
            {/* Banner */}
            {rescue?.banner_url && (
              <div className="rounded-2xl overflow-hidden mb-8 h-64 md:h-80">
                <img 
                  src={rescue.banner_url} 
                  alt={rescue.name} 
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            {/* Organization Info */}
            <div className="bg-white rounded-2xl shadow-lg p-8 mb-12">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-8">
                <div className="flex-1">
                  {rescue?.logo_url && (
                    <img 
                      src={rescue.logo_url} 
                      alt={rescueData.name} 
                      className="h-16 mb-4 rounded-lg"
                    />
                  )}
                  <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium mb-4">
                    <Heart className="w-4 h-4" />
                    Rescue & Shelter
                  </div>
                  <h1 className="text-4xl md:text-5xl font-bold text-slate-900 mb-4">{rescueData.name}</h1>

                  <div className="space-y-4">
                    {rescueData.phone && (
                      <div className="flex items-center gap-3 text-slate-700">
                        <Phone className="w-5 h-5 text-primary flex-shrink-0" />
                        <a href={`tel:${rescueData.phone}`} className="hover:text-primary transition">
                          {rescueData.phone}
                        </a>
                      </div>
                    )}
                    <div className="flex items-center gap-3 text-slate-700">
                      <Mail className="w-5 h-5 text-primary flex-shrink-0" />
                      <a href={`mailto:${rescueData.email}`} className="hover:text-primary transition">
                        {rescueData.email}
                      </a>
                    </div>
                    {rescueData.website && (
                      <div className="flex items-center gap-3 text-slate-700">
                        <Globe className="w-5 h-5 text-primary flex-shrink-0" />
                        <a
                          href={rescueData.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-primary transition break-all"
                        >
                          {rescueData.website}
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-primary/5 border border-primary/20 rounded-2xl p-8 md:w-80 space-y-4">
                  <div className="text-center">
                    <div className="text-5xl font-bold text-primary mb-1">{pets.length}</div>
                    <div className="text-slate-700 font-medium">Pets Available</div>
                    <div className="text-slate-500 text-sm mt-1">Give a home to a pet in need</div>
                  </div>
                  {pets.filter(p => p.shelter_status?.toLowerCase().includes('foster')).length > 0 && (
                    <div className="text-center border-t border-primary/20 pt-4">
                      <div className="text-5xl font-bold text-primary mb-1">
                        {pets.filter(p => p.shelter_status?.toLowerCase().includes('foster')).length}
                      </div>
                      <div className="text-slate-700 font-medium">Available for Foster</div>
                      <div className="text-slate-500 text-sm mt-1">Open your home temporarily</div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Gallery Section */}
            {rescue?.banner_url && (
              <div className="mb-12">
                <h2 className="text-2xl font-bold text-slate-900 mb-6">Our Facility</h2>
                <RescueGallery photos={[rescue.banner_url, rescue.logo_url].filter(Boolean)} />
              </div>
            )}

            {/* Mission & Services Section */}
            {(rescue?.mission_statement || rescue?.services_offered?.length > 0 || rescue?.facebook_url || rescue?.instagram_url || rescue?.twitter_url || rescue?.youtube_url) && (
              <>
                {rescue?.mission_statement && (
                  <div className="bg-primary/5 rounded-2xl shadow-lg p-8 border border-primary/20 mb-6">
                    <h3 className="text-xl font-bold text-slate-900 mb-4">Our Mission</h3>
                    <p className="text-slate-700 leading-relaxed">{rescue.mission_statement}</p>
                  </div>
                )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">

                {rescue?.services_offered?.length > 0 && (
                  <div className="bg-white rounded-2xl shadow-lg p-8 border border-slate-100">
                    <h3 className="text-xl font-bold text-slate-900 mb-4">Services We Offer</h3>
                    <div className="flex flex-wrap gap-2">
                      {rescue.services_offered.map(service => (
                        <span key={service} className="px-3 py-1.5 bg-primary/10 text-primary text-sm rounded-full font-medium">
                          ✓ {service}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {(rescue?.facebook_url || rescue?.instagram_url || rescue?.twitter_url || rescue?.youtube_url) && (
                  <div className="bg-white rounded-2xl shadow-lg p-8 border border-slate-100">
                    <h3 className="text-xl font-bold text-slate-900 mb-4">Follow Us</h3>
                    <div className="flex flex-wrap gap-3">
                      {rescue?.facebook_url && (
                        <a href={rescue.facebook_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition font-medium">
                          f Facebook
                        </a>
                      )}
                      {rescue?.instagram_url && (
                        <a href={rescue.instagram_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition font-medium">
                          📷 Instagram
                        </a>
                      )}
                      {rescue?.twitter_url && (
                        <a href={rescue.twitter_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition font-medium">
                          𝕏 Twitter
                        </a>
                      )}
                      {rescue?.youtube_url && (
                        <a href={rescue.youtube_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg transition font-medium">
                          ▶ YouTube
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
              </>
            )}

            {/* About Section */}
            {rescue?.about && (
              <div className="bg-white rounded-2xl shadow-lg p-8 mb-12">
                <h2 className="text-2xl font-bold text-slate-900 mb-4">About Us</h2>
                <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{rescue.about}</p>
              </div>
            )}

            {/* Photo & Video Gallery */}
            {(rescue?.gallery_photos?.length > 0 || rescue?.gallery_videos?.length > 0) && (
              <div className="mb-12">
                <h2 className="text-2xl font-bold text-slate-900 mb-6">Photo & Video Gallery</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {/* Photos */}
                  {rescue?.gallery_photos?.map((photo, idx) => (
                    <div key={`photo-${idx}`} className="relative group">
                      <img src={photo} alt={`Gallery ${idx}`} className="w-full h-48 rounded-xl object-cover" />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 rounded-xl transition" />
                    </div>
                  ))}
                  
                  {/* Videos */}
                  {rescue?.gallery_videos?.map((video, idx) => (
                    <div key={`video-${idx}`} className="relative group w-full h-48 rounded-xl overflow-hidden bg-slate-900">
                      {video.includes('youtube.com') || video.includes('youtu.be') ? (
                        <iframe
                          title={`Video ${idx}`}
                          src={`https://www.youtube.com/embed/${video.split('v=')[1]?.split('&')[0] || ''}`}
                          className="w-full h-full"
                          allowFullScreen
                        />
                      ) : (
                        <div className="flex items-center justify-center h-full text-white hover:opacity-80 transition">
                          <a href={video} target="_blank" rel="noopener noreferrer" className="font-semibold">
                            Watch Video →
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Location & Map */}
            {(rescue?.address || (rescue?.latitude && rescue?.longitude)) && (
              <div className="mb-12">
                <h2 className="text-2xl font-bold text-slate-900 mb-6">Our Location</h2>
                
                {/* Address Card */}
                {rescue?.address && (
                  <div className="bg-white rounded-2xl shadow-lg p-8 mb-6 border border-slate-100">
                    <div className="space-y-3">
                      {rescue.address && (
                        <div className="flex items-start gap-3">
                          <MapPin className="w-5 h-5 text-primary flex-shrink-0 mt-1" />
                          <div>
                            <p className="text-sm font-medium text-slate-600">Address</p>
                            <p className="text-slate-900 font-medium">{rescue.address}</p>
                          </div>
                        </div>
                      )}
                      {(rescue.city || rescue.state || rescue.zip) && (
                        <div className="flex items-start gap-3 pt-3 border-t border-slate-100">
                          <MapPin className="w-5 h-5 text-primary flex-shrink-0 mt-1" />
                          <div>
                            <p className="text-sm font-medium text-slate-600">Location</p>
                            <p className="text-slate-900 font-medium">
                              {[rescue.city, rescue.state, rescue.zip].filter(Boolean).join(", ")}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Map */}
                {(rescue?.latitude && rescue?.longitude) && (
                  <RescueMap
                    latitude={parseFloat(rescue.latitude)}
                    longitude={parseFloat(rescue.longitude)}
                    rescueName={rescueData.name}
                    address={rescue.address}
                  />
                )}
              </div>
            )}

            {/* Upcoming Events */}
            {events.length > 0 && (
              <div className="mb-12">
                <div className="flex items-center gap-2 mb-4">
                  <Calendar className="w-6 h-6 text-primary" />
                  <h2 className="text-2xl font-bold text-slate-900">Upcoming Events</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {events.map(event => (
                    <EventCard key={event.id} event={event} />
                  ))}
                </div>
              </div>
            )}

            {/* Volunteer Section */}
            {rescue?.accepts_volunteers && (
              <div className="bg-emerald-50 rounded-2xl shadow-lg p-8 mb-12 border border-emerald-200">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-6">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-3">
                      <Users className="w-6 h-6 text-emerald-700" />
                      <h2 className="text-2xl font-bold text-slate-900">Join Our Volunteer Team</h2>
                    </div>
                    {rescue.volunteer_info && (
                      <p className="text-slate-700 leading-relaxed mb-6 whitespace-pre-wrap">
                        {rescue.volunteer_info}
                      </p>
                    )}
                  </div>
                  <Button
                    onClick={() => setShowVolunteerModal(true)}
                    className="bg-emerald-700 hover:bg-emerald-800 whitespace-nowrap"
                  >
                    Express Interest
                  </Button>
                </div>
              </div>
            )}

            {/* Adoptable Pets */}
            <div className="mb-16">
              <div className="mb-8">
                <h2 className="text-3xl font-bold text-slate-900">Available Pets</h2>
                <p className="text-slate-600 mt-2">
                  {pets.length === 0 
                    ? "No pets currently available for adoption." 
                    : `${pets.length} ${pets.length === 1 ? 'pet is' : 'pets are'} waiting for their forever home`}
                </p>
              </div>

              {pets.length > 0 && (
                <div className="space-y-4 mb-8">
                  {/* Search */}
                  <div className="relative">
                    <Search className="absolute left-3 top-3 w-5 h-5 text-slate-300" />
                    <Input
                      placeholder="Search pets by name, breed, or description..."
                      value={petSearchQuery}
                      onChange={(e) => setPetSearchQuery(e.target.value)}
                      className="pl-10 py-2 rounded-lg border-slate-200"
                    />
                  </div>

                  {/* Filters */}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant={petFilters.species.includes("dog") ? "default" : "outline"}
                      size="sm"
                      onClick={() => setPetFilters(prev => ({
                        ...prev,
                        species: prev.species.includes("dog")
                          ? prev.species.filter(s => s !== "dog")
                          : [...prev.species, "dog"]
                      }))}
                    >
                      🐕 Dogs
                    </Button>
                    <Button
                      variant={petFilters.species.includes("cat") ? "default" : "outline"}
                      size="sm"
                      onClick={() => setPetFilters(prev => ({
                        ...prev,
                        species: prev.species.includes("cat")
                          ? prev.species.filter(s => s !== "cat")
                          : [...prev.species, "cat"]
                      }))}
                    >
                      🐈 Cats
                    </Button>
                    <Button
                      variant={petFilters.specialNeeds ? "default" : "outline"}
                      size="sm"
                      onClick={() => setPetFilters(prev => ({
                        ...prev,
                        specialNeeds: !prev.specialNeeds
                      }))}
                    >
                      Special Needs
                    </Button>
                    <Button
                      variant={petFilters.availableForFoster ? "default" : "outline"}
                      size="sm"
                      onClick={() => setPetFilters(prev => ({
                        ...prev,
                        availableForFoster: !prev.availableForFoster
                      }))}
                    >
                      Foster Available
                    </Button>
                    {(petSearchQuery || petFilters.species.length > 0 || petFilters.specialNeeds || petFilters.availableForFoster) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setPetSearchQuery("");
                          setPetFilters({ species: [], specialNeeds: false, availableForFoster: false });
                        }}
                        className="text-red-600"
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {pets.length > 0 ? (
                <>
                  {filteredPets.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                      {filteredPets.map(pet => (
                        <PetCard key={pet.id} pet={pet} petType="adoptable" />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12 bg-slate-50 rounded-lg">
                      <p className="text-slate-600">No pets match your filters.</p>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-16">
                  <div className="text-6xl mb-4">🐾</div>
                  <p className="text-slate-600">No pets currently available</p>
                </div>
              )}
            </div>

            {/* Sponsors Section */}
            {rescue?.sponsors?.length > 0 && (
              <div className="mb-12">
                <h2 className="text-2xl font-bold text-slate-900 mb-6">Our Sponsors</h2>
                <div className="flex flex-wrap gap-6 items-center">
                  {rescue.sponsors.map((sponsor, idx) => (
                    <a
                      key={idx}
                      href={sponsor.url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center gap-2 group p-4 bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition min-w-[100px]"
                    >
                      {sponsor.photo_url ? (
                        <img src={sponsor.photo_url} alt={sponsor.name} className="h-14 max-w-[120px] object-contain" />
                      ) : (
                        <div className="h-14 w-24 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400 text-xs">No logo</div>
                      )}
                      {sponsor.name && (
                        <span className="text-sm font-semibold text-slate-700 group-hover:text-rose-600 transition text-center">{sponsor.name}</span>
                      )}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Sponsors Section */}
            {rescue?.sponsors?.length > 0 && (
              <div className="mb-12">
                <h2 className="text-2xl font-bold text-slate-900 mb-6">Our Sponsors</h2>
                <div className="flex flex-wrap gap-6 items-center">
                  {rescue.sponsors.map((sponsor, idx) => (
                    <a
                      key={idx}
                      href={sponsor.url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col items-center gap-2 group p-4 bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition min-w-[100px]"
                    >
                      {sponsor.photo_url ? (
                        <img src={sponsor.photo_url} alt={sponsor.name} className="h-14 max-w-[120px] object-contain" />
                      ) : (
                        <div className="h-14 w-24 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400 text-xs">No logo</div>
                      )}
                      {sponsor.name && (
                        <span className="text-sm font-semibold text-slate-700 group-hover:text-rose-600 transition text-center">{sponsor.name}</span>
                      )}
                    </a>
                  ))}
                </div>
              </div>
            )}

          </>
        ) : (
          <div className="text-center py-20">
            <h2 className="text-2xl font-bold text-slate-800">No rescue information found</h2>
            <Link to={createPageUrl("Adopt")}>
              <Button className="mt-4">Browse Other Rescues</Button>
            </Link>
          </div>
        )}

        {/* Volunteer Modal */}
        {showVolunteerModal && (
          <VolunteerModal
            rescueEmail={resolvedEmail}
            rescueName={rescueData?.name}
            onClose={() => setShowVolunteerModal(false)}
          />
        )}
      </div>
    </div>
  );
}