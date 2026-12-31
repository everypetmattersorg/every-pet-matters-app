import { Heart, Share2, MapPin, GitCompare, ClipboardList } from "lucide-react";
import PetPillTags from "@/components/pets/PetPillTags";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useState, useEffect, useRef } from "react";
import { createPageUrl } from "@/utils";
import { base44 } from "@/api/supabaseClient";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import AdoptionApplicationForm from "@/components/adoption/AdoptionApplicationForm";
import AnimalId from "./AnimalId";
import { shelterAction } from "@/lib/shelterAction";

export default function AdoptablePetCard({ pet, onSelect, isComparing, onToggleCompare, shelterLocMap, rescue }) {
  const action = shelterAction(pet);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [user, setUser] = useState(null);
  const shareRef = useRef(null);

  const rescueAcceptsApplications = rescue?.accept_adopt_applications !== false;

  useEffect(() => {
    base44.auth.me().then(u => {
      setUser(u);
      if (!u) return;
      base44.entities.Favorite.filter({ user_email: u.email, pet_id: pet.id, pet_type: 'adoptable' })
        .then(favs => setIsFavorited(favs.length > 0))
        .catch(() => {});
    }).catch(() => {});
  }, [pet.id]);

  const favoriteMutation = useMutation({
    mutationFn: async () => {
      if (!user) { toast.error('Sign in to save pets'); return; }
      if (isFavorited) {
        const favs = await base44.entities.Favorite.filter({ user_email: user.email, pet_id: pet.id, pet_type: 'adoptable' });
        if (favs.length > 0) await base44.entities.Favorite.delete(favs[0].id);
      } else {
        await base44.entities.Favorite.create({ user_email: user.email, pet_id: pet.id, pet_type: 'adoptable' });
      }
    },
    onSuccess: () => {
      setIsFavorited(f => !f);
      toast.success(isFavorited ? 'Removed from saved pets' : 'Saved!');
    },
  });

  useEffect(() => {
    if (!showShareMenu) return;
    const handler = (e) => { if (shareRef.current && !shareRef.current.contains(e.target)) setShowShareMenu(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showShareMenu]);

  const handleShare = (platform) => {
    const url = `${window.location.origin}/api/pet-og?id=${encodeURIComponent(pet.id)}`;
    const text = `Check out ${pet.name} available for adoption!`;
    const shareUrls = {
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      twitter: `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text + " " + url)}`,
      copy: null
    };
    if (platform === "copy") {
      navigator.clipboard.writeText(url);
      alert("Link copied to clipboard!");
    } else {
      window.open(shareUrls[platform], "_blank", "width=600,height=400");
    }
    setShowShareMenu(false);
  };

  const ageDisplay = (() => {
    if (pet.age_years && pet.age_months) return `${pet.age_years} yr ${pet.age_months} mo`;
    if (pet.age_years) return `${pet.age_years} ${pet.age_years === 1 ? 'year' : 'years'}`;
    if (pet.age_months) return `${pet.age_months} ${pet.age_months === 1 ? 'month' : 'months'}`;
    return pet.age || null;
  })();

  const shelterKey = (pet.rescue_name || pet.source || '').toLowerCase();
  const shelterInfo = shelterLocMap?.[shelterKey];
  const city = pet.rescue_city || shelterInfo?.city || '';
  const state = pet.rescue_state || shelterInfo?.state || '';
  const location = pet.rescue_address ? pet.rescue_address : city && state ? `${city}, ${state}` : city || state || pet.location || null;

  return (
    <div onClick={onSelect} className={`relative ${showShareMenu ? 'z-[100]' : ''}`}>
      <Card className={`bg-white border overflow-hidden transition-shadow h-full flex flex-col cursor-pointer hover:shadow-lg ${isComparing ? "ring-2 ring-violet-400" : ""}`} style={{ borderColor: '#e8dfd6', borderRadius: 16 }}>
        {/* Image */}
        <div className="relative aspect-square overflow-hidden" style={{ background: 'linear-gradient(135deg, #2d7a45, #0F3D1F)' }}>
          {pet.photo_url ? (
            <img src={pet.photo_url} alt={pet.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-6xl" style={{ background: 'linear-gradient(135deg, #2d7a45, #0F3D1F)' }}>🐾</div>
          )}

          {/* Source badge and pill tags share one row, and stack when they don't both fit */}
          <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-1.5">
            {(pet.rescue_name || pet.source) && (
              <span style={{ backgroundColor: '#eab308', color: '#fff', fontSize: '11px', lineHeight: '16px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px' }}>
                {pet.rescue_name || pet.source}
              </span>
            )}
            <PetPillTags pet={pet} source="adoptable" inline />
          </div>

          {/* Urgent badge */}
          {pet.is_urgent && (
            <div className="absolute top-3 left-3 text-white px-2.5 py-1 rounded-full text-xs font-bold" style={{ background: '#b1511d' }}>
              urgent
            </div>
          )}

          {/* Heart / save button */}
          <button
            onClick={(e) => { e.stopPropagation(); favoriteMutation.mutate(); }}
            title={isFavorited ? "Remove from saved" : "Save pet"}
            className="absolute top-3 right-3 bg-white/90 hover:bg-white p-2 rounded-full transition"
          >
            <Heart className={`w-4 h-4 ${isFavorited ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
          </button>

          {/* Compare button */}
          {onToggleCompare && (
            <button
              onClick={(e) => { e.stopPropagation(); onToggleCompare(e); }}
              title={isComparing ? "Remove from compare" : "Add to compare"}
              className={`absolute top-3 right-12 bg-white/90 hover:bg-white p-2 rounded-full transition ${isComparing ? "text-violet-600" : "text-slate-400"}`}
            >
              <GitCompare className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content */}
        <CardContent className="p-4 flex-1 flex flex-col">
          {/* Name + location row */}
          <div className="flex items-start justify-between gap-2 mb-1">
            <h3 className="font-black text-base" style={{ color: '#0F3D1F', letterSpacing: '-0.01em' }}>{pet.name}<AnimalId pet={pet} /></h3>
            {pet.stipend_available && (
              <span className="shrink-0 text-xs font-bold px-2 py-0.5 rounded-full" style={{ background: '#fce8dd', color: '#712B13' }}>stipend</span>
            )}
          </div>
          {location && (
            <p className="text-xs flex items-center gap-1 mb-3" style={{ color: '#b1511d' }}>
              <MapPin className="w-3 h-3" />{location}
            </p>
          )}

          {/* Pill tags */}
          <div className="flex flex-wrap gap-1.5">
            {pet.breed && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#f0ece8', color: '#444' }}>{pet.breed}</span>
            )}
            {ageDisplay && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#f0ece8', color: '#444' }}>{ageDisplay}</span>
            )}
            {pet.gender && pet.gender !== 'unknown' && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full capitalize" style={{ background: '#f0ece8', color: '#444' }}>{pet.gender}</span>
            )}
            {pet.size && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full capitalize" style={{ background: '#f0ece8', color: '#444' }}>{pet.size}</span>
            )}
            {pet.energy_level && !pet.is_urgent && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full capitalize" style={{ background: '#f0ece8', color: '#444' }}>{pet.energy_level} energy</span>
            )}
            {pet.adoption_fee && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#f0ece8', color: '#444' }}>${pet.adoption_fee} fee</span>
            )}
            {pet.source === 'PACC Rescue Portal' && pet.shelter_level && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#dcf0e4', color: '#27500A' }}>{pet.shelter_level}</span>
            )}
            {pet.shelter_status && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full capitalize" style={{ background: '#dcf0e4', color: '#27500A' }}>{pet.shelter_status}</span>
            )}
            {pet.foster_url && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#fce8dd', color: '#712B13' }}>foster available</span>
            )}
            {pet.special_needs && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#fef3e0', color: '#633806' }}>special needs</span>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 mt-auto pt-3 relative">
            {action ? (
              <Button
                asChild
                className="flex-1 text-white text-xs h-8 font-bold rounded-full"
                style={{ background: '#0F3D1F' }}
              >
                <a href={action.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                  <ClipboardList className="w-3 h-3 mr-1" />
                  {action.shortLabel || action.label}
                </a>
              </Button>
            ) : rescueAcceptsApplications ? (
              <Button
                className="flex-1 text-white text-xs h-8 font-bold rounded-full"
                style={{ background: '#0F3D1F' }}
                onClick={(e) => { e.stopPropagation(); setShowApplyModal(true); }}
              >
                <ClipboardList className="w-3 h-3 mr-1" />
                apply to adopt
              </Button>
            ) : (
              <Button
                className="flex-1 text-white text-xs h-8 font-bold rounded-full"
                style={{ background: '#0F3D1F' }}
                onClick={(e) => { e.stopPropagation(); onSelect(); }}
              >
                <Heart className="w-3 h-3 mr-1" />
                learn more
              </Button>
            )}
            <Button
              variant="outline"
              className="flex-1 text-xs h-8 rounded-full font-semibold"
              style={{ borderColor: '#e8dfd6', color: '#6b7280' }}
              onClick={(e) => { e.stopPropagation(); setShowShareMenu(!showShareMenu); }}
            >
              <Share2 className="w-3 h-3 mr-1" />
              share
            </Button>
          </div>
        </CardContent>
      </Card>

      {showApplyModal && (
        <div
          className="fixed inset-0 bg-black/50 z-[200] flex items-center justify-center p-4"
          onClick={() => setShowApplyModal(false)}
        >
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <AdoptionApplicationForm
              pet={pet}
              rescue={rescue || { email: pet.rescue_email, name: pet.rescue_name }}
              onSubmitted={() => {
                setShowApplyModal(false);
                toast.success('Application submitted! The rescue will be in touch.');
              }}
              onClose={() => setShowApplyModal(false)}
            />
          </div>
        </div>
      )}

      {showShareMenu && (
        <div
          ref={shareRef}
          className="absolute bottom-14 right-2 bg-white border border-slate-200 rounded-lg shadow-xl p-2 z-50 w-40"
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => handleShare("facebook")} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">Facebook</button>
          <button onClick={() => handleShare("twitter")} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">Twitter</button>
          <button onClick={() => handleShare("whatsapp")} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">WhatsApp</button>
          <button onClick={() => handleShare("copy")} className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 rounded">Copy Link</button>
        </div>
      )}
    </div>
  );
}