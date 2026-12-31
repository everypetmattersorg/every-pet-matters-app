import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { HERO_COLORS } from '@/lib/heroConfig';
import { ArrowLeft, Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import PetForm from '../components/pets/PetForm';
import { toast } from 'sonner';
import { reportPet } from '@/lib/lostFound';

export default function ReportFound() {
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (formData) => {
    setIsSubmitting(true);
    try {
      await reportPet('found', formData);
      toast.success('Found pet report submitted successfully!');
      navigate(createPageUrl('LostAndFound'));
    } catch (err) {
      toast.error(err.message || 'Your report could not be saved. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen" style={{ background: '#FAF5F0' }}>
      {/* Split Header */}
      <div className="px-4 py-6" style={{ background: HERO_COLORS.background }}>
        <div className="max-w-6xl mx-auto rounded-2xl overflow-hidden flex flex-col md:flex-row" style={{ minHeight: '340px' }}>
          {/* Left: photo */}
          <div className="md:w-1/2 w-full min-h-48 md:min-h-0">
            <img src="/images/2a2c5cb58_havasupai-325.JPG"
            alt="Report found pet"
            className="w-full h-full object-cover"
            style={{ display: 'block' }} />
          </div>
          {/* Right: panel */}
          <div className="md:w-1/2 w-full flex flex-col justify-center px-10 py-10" style={{ background: HERO_COLORS.panelBg }}>
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-medium mb-5 self-start" style={{ background: HERO_COLORS.badgeBg, color: HERO_COLORS.badgeText }}>
              <Heart className="w-4 h-4" /> help reunite lost and found pets with their families
            </div>
            <h1 className="text-5xl font-black mb-4 leading-tight" style={{ color: HERO_COLORS.panelText }}>report a found pet</h1>
            <p className="text-lg max-w-sm leading-relaxed mb-6" style={{ color: HERO_COLORS.panelSubtext }}>found a stray? provide as many details as possible. your photos & descriptions can make the difference between a lost pet and a reunited family.</p>
            <Link to={createPageUrl('LostAndFound')}>
              <Button className="self-start h-11 px-6 font-semibold rounded-xl bg-[#af501d] hover:bg-[#8f3f15] text-white">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to lost & found
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-4xl mx-auto px-4 py-10 -mt-6">
        <PetForm 
          formType="found"
          onSubmit={handleSubmit}
          isSubmitting={isSubmitting}
        />
      </div>
    </div>
  );
}