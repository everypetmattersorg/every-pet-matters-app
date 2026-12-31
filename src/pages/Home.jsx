import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { base44 } from '@/api/supabaseClient';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Heart, Calendar, MapPin, ExternalLink } from 'lucide-react';

function UpcomingEvents() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['eventbrite-events'],
    queryFn: async () => {
      const res = await fetch('/api/eventbrite-events');
      if (!res.ok) throw new Error('Failed to load events');
      return res.json();
    },
    staleTime: 1000 * 60 * 5,
  });

  const events = data?.events || [];

  if (isLoading) {
    return (
      <div className="mb-20">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-3xl font-black" style={{ color: '#0F3D1F' }}>Upcoming Events</h2>
            <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Events from Every Pet Matters</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1,2,3].map(i => (
            <div key={i} className="bg-white rounded-2xl overflow-hidden border animate-pulse" style={{ borderColor: '#DEC0AA' }}>
              <div className="h-40 bg-slate-100" />
              <div className="p-5 space-y-3">
                <div className="h-4 bg-slate-100 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-3 bg-slate-100 rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || events.length === 0) return null;

  return (
    <div className="mb-20">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <div style={{ width: 4, height: 28, background: '#b1511d', borderRadius: 2, flexShrink: 0 }} />
          <div>
            <h2 className="text-2xl font-black" style={{ color: '#0F3D1F', letterSpacing: '-0.02em' }}>upcoming events</h2>
            <p className="text-sm mt-1 font-medium" style={{ color: '#6b7280' }}>events from every pet matters</p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {events.slice(0, 6).map(event => {
          const date = event.start ? new Date(event.start) : null;
          const dateStr = date ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : null;
          const timeStr = date ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : null;
          return (
            <a key={event.id} href={event.url} target="_blank" rel="noopener noreferrer"
              className="group bg-white rounded-2xl overflow-hidden border shadow-md hover:shadow-xl transition flex flex-col"
              style={{ borderColor: '#DEC0AA' }}>
              {event.image ? (
                <div className="h-40 overflow-hidden">
                  <img src={event.image} alt={event.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                </div>
              ) : (
                <div className="h-40 flex items-center justify-center text-5xl" style={{ background: '#EBF3EE' }}>🐾</div>
              )}
              <div className="p-5 flex flex-col flex-1">
                <h3 className="font-black text-base leading-tight mb-2 line-clamp-2 group-hover:underline" style={{ color: '#0F3D1F' }}>{event.name}</h3>
                {dateStr && (
                  <div className="flex items-center gap-1.5 text-sm mb-1" style={{ color: '#D3713C' }}>
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>{dateStr}{timeStr ? ` · ${timeStr}` : ''}</span>
                  </div>
                )}
                {event.venue?.address && (
                  <div className="flex items-start gap-1.5 text-sm" style={{ color: '#2B5242' }}>
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="line-clamp-1">{event.venue.address}</span>
                  </div>
                )}
                {event.is_online && !event.venue?.address && (
                  <div className="flex items-center gap-1.5 text-sm" style={{ color: '#2B5242' }}>
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>Online Event</span>
                  </div>
                )}
                <div className="mt-auto pt-3 flex items-center gap-1 text-xs font-semibold" style={{ color: '#D3713C' }}>
                  {event.is_free ? 'Free' : 'Register'}
                  <ExternalLink className="w-3 h-3" />
                </div>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export default function Home() {
  const { data: lostFoundPets = [] } = useQuery({
    queryKey: ['home-lost-found-pets'],
    queryFn: () => base44.entities.Pet.list('-created_date', 50)
  });

  const { data: adoptablePetsManual = [] } = useQuery({
    queryKey: ['home-adoptable-manual'],
    queryFn: () => base44.entities.AdoptablePet.filter({ status: 'available' }, '-created_date', 10000)
  });

  const { data: adoptablePetsSynced = [] } = useQuery({
    queryKey: ['home-adoptable-synced'],
    queryFn: () => base44.entities.Pet.filter({ adoption_status: 'Available' }, '-created_date', 10000)
  });

  const { data: urgentPets = [] } = useQuery({
    queryKey: ['home-urgent-count'],
    queryFn: () => base44.entities.AdoptablePet.filter({ is_urgent: true }, '-created_date', 1000)
  });

  const pets = lostFoundPets;

  const stats = {
    lost: pets.filter((p) => p.status === 'lost').length,
    found: pets.filter((p) => p.status === 'found').length,
    reunited: pets.filter((p) => p.status === 'reunited').length,
    adoptable: adoptablePetsManual.length + adoptablePetsSynced.filter(p => !p.hidden_from_public).length
  };

  return (
    <div className="min-h-screen" style={{ background: '#FAF5F0' }}>
      {/* Hero Section */}
      <div className="relative overflow-hidden min-h-[480px] flex items-center">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: 'url(https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/69a0f10efc1058c9e80d1210/cb9af1371_cathedralrocktooakcreek-102.jpg)' }} />
        <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,.45)' }} />
        <div className="relative text-white mx-auto px-6 py-20 max-w-7xl md:py-28 w-full">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs mb-5 font-semibold" style={{ background: 'rgba(177,81,29,.22)', border: '1px solid rgba(177,81,29,.45)', color: '#e8835a' }}>
              <Heart className="w-3.5 h-3.5" />
              <span>connecting rescues &amp; families</span>
            </div>
            <h1 className="mb-5 font-black leading-none" style={{ fontSize: 'clamp(3rem, 7vw, 5.5rem)', letterSpacing: '-0.03em', color: '#fff', textShadow: '0 2px 16px rgba(0,0,0,.3)' }}>
              yes, <span style={{ color: '#e8835a' }}>every</span> pet.
            </h1>
            <p className="mb-8 text-base md:text-lg max-w-xl font-medium" style={{ color: 'rgba(255,255,255,.75)', lineHeight: 1.65 }}>we believe that every pet deserves a safe, loving home. connecting rescues, shelters, and families across the region.</p>
            <div className="flex flex-wrap gap-3">
              <Link to={createPageUrl('Adopt')}>
                <button className="flex items-center gap-2 px-7 py-3.5 text-white font-bold rounded-full transition text-sm" style={{ background: '#b1511d' }}>
                  <Heart className="w-4 h-4" /> find a pet
                </button>
              </Link>
              <Link to={createPageUrl('Volunteer')}>
                <button className="px-7 py-3.5 font-bold rounded-full transition text-sm" style={{ background: 'rgba(255,255,255,.12)', border: '1.5px solid rgba(255,255,255,.3)', color: '#fff' }}>get involved</button>
              </Link>
            </div>
            <div className="flex gap-8 mt-10">
              <div>
                <div className="text-2xl font-black text-white">{stats.adoptable}+</div>
                <div className="text-xs font-medium mt-0.5" style={{ color: 'rgba(255,255,255,.5)', textTransform: 'uppercase', letterSpacing: '.05em' }}>animals available</div>
              </div>
              <div>
                <div className="text-2xl font-black text-white">{stats.reunited}</div>
                <div className="text-xs font-medium mt-0.5" style={{ color: 'rgba(255,255,255,.5)', textTransform: 'uppercase', letterSpacing: '.05em' }}>reunited</div>
              </div>
              {urgentPets.length > 0 && (
                <Link to={createPageUrl('Urgent')} className="group">
                  <div className="text-2xl font-black" style={{ color: '#e8835a' }}>{urgentPets.length}</div>
                  <div className="text-xs font-medium mt-0.5 group-hover:underline" style={{ color: 'rgba(232,131,90,.8)', textTransform: 'uppercase', letterSpacing: '.05em' }}>urgent cases</div>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-5">
          <div className="rounded-2xl p-5 text-center border" style={{ background: '#FDF0E8', borderColor: '#e8c8b0' }}>
            <div className="text-3xl md:text-4xl font-black" style={{ color: '#A33407' }}>{stats.lost}</div>
            <div className="text-xs mt-1 font-bold uppercase tracking-wider" style={{ color: '#6b7280' }}>lost pets</div>
          </div>
          <div className="rounded-2xl p-5 text-center border" style={{ background: '#FFFBEB', borderColor: '#fcd34d' }}>
            <div className="text-3xl md:text-4xl font-black" style={{ color: '#2B5242' }}>{stats.found}</div>
            <div className="text-xs mt-1 font-bold uppercase tracking-wider" style={{ color: '#6b7280' }}>found pets</div>
          </div>
          <Link to={createPageUrl('Reunited')} className="rounded-2xl p-5 text-center border hover:shadow-md transition" style={{ background: '#EBF3EE', borderColor: '#a3c4b0' }}>
            <div className="text-3xl md:text-4xl font-black" style={{ color: '#0F3D1F' }}>{stats.reunited}</div>
            <div className="text-xs mt-1 font-bold uppercase tracking-wider" style={{ color: '#6b7280' }}>reunited</div>
          </Link>
          <Link to={createPageUrl('Adopt')} className="rounded-2xl p-5 text-center border hover:shadow-md transition" style={{ background: '#FDF0E8', borderColor: '#e8c8b0' }}>
            <div className="text-3xl md:text-4xl font-black" style={{ color: '#b1511d' }}>{stats.adoptable}</div>
            <div className="text-xs mt-1 font-bold uppercase tracking-wider" style={{ color: '#6b7280' }}>adoptable pets</div>
          </Link>
        </div>
      </div>

      {/* Featured Sections */}
      <div className="max-w-7xl mx-auto pr-4 pl-4 pt-8 pb-8">

        {/* Adoption Section */}
        <div className="mb-20">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div style={{ width: 4, height: 28, background: '#b1511d', borderRadius: 2, flexShrink: 0 }} />
              <div>
                <h2 className="text-2xl font-black" style={{ color: '#0F3D1F', letterSpacing: '-0.02em' }}>find your perfect pet</h2>
                <p className="text-sm mt-1 font-medium" style={{ color: '#6b7280' }}>browse adoptable pets and find your next family member</p>
              </div>
            </div>
            <Link to={createPageUrl('Adopt')}>
              <button className="px-5 py-2.5 font-bold rounded-full transition text-sm" style={{ background: '#0F3D1F', color: '#fff' }}>browse all</button>
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Link to={createPageUrl('Adopt')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">🐕</div>
              <h3 className="text-xl font-black" style={{ color: '#0F3D1F' }}>see adoptable pets</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Explore all available pets ready for adoption</p>
            </Link>
            <Link to={createPageUrl('Urgent')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">🚨</div>
              <h3 className="text-xl font-black" style={{ color: '#A33407' }}>urgent cases</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Pets in immediate need of rescue or foster care</p>
            </Link>
            <Link to={createPageUrl('Recommendations')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">✨</div>
              <h3 className="text-xl font-black" style={{ color: '#D3713C' }}>Pet Recs</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Find pets matched to your preferences</p>
            </Link>
          </div>
        </div>

        {/* Lost & Found Section */}
        <div className="mb-20 rounded-3xl pr-10 pl-10 pb-8 pt-8" style={{ background: 'linear-gradient(135deg, #EBF3EE 0%, #F5EDE6 100%)' }}>
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div style={{ width: 4, height: 28, background: '#b1511d', borderRadius: 2, flexShrink: 0 }} />
              <div>
                <h2 className="text-2xl font-black" style={{ color: '#0F3D1F', letterSpacing: '-0.02em' }}>help lost &amp; found pets</h2>
                <p className="text-sm mt-1 font-medium" style={{ color: '#6b7280' }}>report, find, and reunite lost and found animals</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-5">
            <Link to={createPageUrl('LostAndFound')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition">
              <div className="text-5xl mb-4">📋</div>
              <h3 className="text-xl font-black" style={{ color: '#0F3D1F' }}>Lost &amp; Found Listings</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Browse all lost and found pet reports with filters and maps</p>
            </Link>
            <Link to={`${createPageUrl('LostAndFound')}?tab=photo-match`} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition">
              <div className="text-5xl mb-4">📸</div>
              <h3 className="text-xl font-black" style={{ color: '#D3713C' }}>Photo Match</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Upload a photo to find matching lost or found pets</p>
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Link to={createPageUrl('ReportLost')} className="group rounded-2xl p-6 border-2 transition" style={{ background: '#FDF0E8', borderColor: '#D3713C' }}>
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-6 h-6" style={{ color: '#A33407' }} />
                <div>
                  <h4 className="font-black" style={{ color: '#0F3D1F' }}>Report Lost Pet</h4>
                  <p className="text-sm font-medium" style={{ color: '#2B5242' }}>Help spread the word about your missing pet</p>
                </div>
              </div>
            </Link>
            <Link to={createPageUrl('ReportFound')} className="group rounded-2xl p-6 border-2 transition" style={{ background: '#EBF3EE', borderColor: '#2B5242' }}>
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6" style={{ color: '#2B5242' }} />
                <div>
                  <h4 className="font-black" style={{ color: '#0F3D1F' }}>Report Found Pet</h4>
                  <p className="text-sm font-medium" style={{ color: '#2B5242' }}>Help reunite a found pet with their family</p>
                </div>
              </div>
            </Link>
          </div>
        </div>

        {/* Upcoming Events Section */}
        <UpcomingEvents />

        {/* Community Section */}
        <div className="mb-20">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div style={{ width: 4, height: 28, background: '#b1511d', borderRadius: 2, flexShrink: 0 }} />
              <div>
                <h2 className="text-2xl font-black" style={{ color: '#0F3D1F', letterSpacing: '-0.02em' }}>join our pet community</h2>
                <p className="text-sm mt-1 font-medium" style={{ color: '#6b7280' }}>connect with fellow pet lovers and get resources</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Link to={createPageUrl('Events')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">🎉</div>
              <h3 className="text-xl font-black" style={{ color: '#D3713C' }}>Events</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Find adoption events, volunteer days, and meetups</p>
            </Link>
            <Link to={createPageUrl('Community')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">👥</div>
              <h3 className="text-xl font-black" style={{ color: '#D3713C' }}>Community</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Share stories, photos, and connect with other pet owners</p>
            </Link>
            <Link to={createPageUrl('Resources')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">📚</div>
              <h3 className="text-xl font-black" style={{ color: '#D3713C' }}>Resources</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Find guides, support organizations, and helpful articles</p>
            </Link>
          </div>
        </div>

        {/* Services Section */}
        <div>
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div style={{ width: 4, height: 28, background: '#b1511d', borderRadius: 2, flexShrink: 0 }} />
              <div>
                <h2 className="text-2xl font-black" style={{ color: '#0F3D1F', letterSpacing: '-0.02em' }}>pet services &amp; discounts</h2>
                <p className="text-sm mt-1 font-medium" style={{ color: '#6b7280' }}>find vets, groomers, trainers, and exclusive deals</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Link to={createPageUrl('Services')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">🏥</div>
              <h3 className="text-xl font-black" style={{ color: '#2B5242' }}>Services</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Browse vetted pet care services near you</p>
            </Link>
            <Link to={createPageUrl('Discounts')} className="group bg-white rounded-2xl p-8 shadow-md hover:shadow-xl transition border" style={{ borderColor: '#DEC0AA' }}>
              <div className="text-5xl mb-4">🏷️</div>
              <h3 className="text-xl font-black" style={{ color: '#D3713C' }}>Discounts</h3>
              <p className="mt-2 font-medium" style={{ color: '#2B5242' }}>Exclusive deals from pet-friendly businesses</p>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}