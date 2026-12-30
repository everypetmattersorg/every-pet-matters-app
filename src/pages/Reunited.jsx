import React from 'react';
import { HERO_COLORS } from '@/lib/heroConfig';
import { base44 } from '@/api/supabaseClient';
import { useQuery } from '@tanstack/react-query';
import { Heart, PartyPopper } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const petTypeIcons = { dog: '🐕', cat: '🐱', bird: '🐦', rabbit: '🐰', other: '🐾' };

export default function Reunited() {
  const { data: pets = [], isLoading } = useQuery({
    queryKey: ['reunitedPets'],
    queryFn: () => base44.entities.LostFoundPet.list('-created_date', 200),
    select: (data) => data.filter((p) => p.status === 'reunited'),
  });

  return (
    <div className="min-h-screen" style={{ background: '#FAF5F0' }}>
      {/* Hero */}
      <div className="px-4 py-6" style={{ background: HERO_COLORS.background }}>
        <div className="max-w-6xl mx-auto rounded-2xl overflow-hidden flex flex-col md:flex-row" style={{ minHeight: '300px' }}>
          <div className="md:w-1/2 w-full min-h-48 md:min-h-0">
            <img src="/images/5dca1f7ec_IMG_9641.JPG" alt="Reunited pets" className="w-full h-full object-cover" style={{ display: 'block' }} />
          </div>
          <div className="md:w-1/2 w-full flex flex-col justify-center px-10 py-10" style={{ background: HERO_COLORS.panelBg }}>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-medium mb-5 self-start" style={{ background: HERO_COLORS.badgeBg, color: HERO_COLORS.badgeText }}>
              <PartyPopper className="w-4 h-4" /> happy reunions
            </div>
            <h1 className="text-5xl font-black mb-4 leading-tight" style={{ color: HERO_COLORS.panelText }}>reunited</h1>
            <p className="text-lg max-w-sm leading-relaxed mb-6" style={{ color: HERO_COLORS.panelSubtext }}>
              Every reunion is a reminder of why this community matters. These {pets.length > 0 ? pets.length : ''} pets made it home.
            </p>
            <Link to={createPageUrl('LostAndFound')}>
              <Button size="lg" className="self-start h-11 px-6 font-semibold rounded-xl bg-[#2B5242] hover:bg-[#1e3a2e] text-white">
                <Heart className="w-4 h-4 mr-2" /> Back to Lost & Found
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Grid */}
      <div className="max-w-6xl mx-auto px-4 py-10">
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="rounded-2xl overflow-hidden bg-white shadow">
                <Skeleton className="aspect-square" />
                <div className="p-4 space-y-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : pets.length === 0 ? (
          <div className="text-center py-24">
            <div className="text-6xl mb-4">🐾</div>
            <h3 className="text-xl font-semibold text-slate-700 mb-2">No reunions recorded yet</h3>
            <p className="text-slate-500">When a lost or found pet is marked as reunited, they'll appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {pets.map((pet) => (
              <div key={pet.id} className="rounded-2xl overflow-hidden bg-white shadow-md hover:shadow-lg transition-shadow">
                {/* Photo */}
                <div className="relative aspect-square bg-gradient-to-br from-violet-50 to-slate-100 overflow-hidden">
                  {pet.photo_url ? (
                    <img src={pet.photo_url} alt={pet.name || 'Pet'} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-6xl">
                      {petTypeIcons[pet.pet_type] || '🐾'}
                    </div>
                  )}
                  <div className="absolute top-3 right-3 bg-violet-600 text-white text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1">
                    <PartyPopper className="w-3 h-3" /> reunited
                  </div>
                </div>
                {/* Info */}
                <div className="p-4">
                  <h3 className="font-semibold text-slate-800 text-base mb-1">
                    {pet.name || `${(pet.pet_type || 'pet').charAt(0).toUpperCase() + (pet.pet_type || 'pet').slice(1)}`}
                  </h3>
                  {pet.location && (
                    <p className="text-xs text-slate-500 mb-1">{pet.location}</p>
                  )}
                  {pet.reunited_date && (
                    <p className="text-xs text-violet-600 font-medium">
                      Reunited {new Date(pet.reunited_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                    </p>
                  )}
                  {pet.resolution_notes && (
                    <p className="text-xs text-slate-500 mt-2 italic">"{pet.resolution_notes}"</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
