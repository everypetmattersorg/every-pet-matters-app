import { ExternalLink } from "lucide-react";

const SECTIONS = [
  ['personality', 'personality'],
  ['with_dogs_cats_kids', 'dogs, cats and kids'],
  ['home_life', 'home life'],
  ['safety', 'safety'],
  ['medical', 'medical'],
  ['needs', 'what this dog needs'],
];

// "2027-01-03" -> "Jan 3" without shifting the day across time zones
const formatDay = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// AI-written summary of a county shelter's notes, with the facts taken directly from the shelter page
export default function ShelterSummary({ pet }) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-3">
        <div style={{ width: 4, height: 24, background: '#b1511d', borderRadius: 2, flexShrink: 0 }} />
        <h3 className="text-lg font-black" style={{ color: '#0F3D1F', letterSpacing: '-0.02em' }}>about {pet.name}</h3>
      </div>

      {pet.e_list_date && (
        <p className="rounded-xl p-3 mb-3 text-sm font-bold" style={{ background: '#fce8dd', color: '#712B13' }}>
          deadline: needs placement by close of business {formatDay(pet.e_list_date)}
        </p>
      )}

      <div className="space-y-3">
        {SECTIONS.filter(([key]) => pet.notes_summary[key]).map(([key, label]) => (
          <div key={key}>
            <p className="text-sm font-bold" style={{ color: '#0F3D1F' }}>{label}</p>
            <p className="text-sm leading-relaxed" style={{ color: '#4b5563' }}>{pet.notes_summary[key]}</p>
          </div>
        ))}
        {pet.bite_history && (
          <div>
            <p className="text-sm font-bold" style={{ color: '#0F3D1F' }}>shelter bite record</p>
            <p className="text-sm leading-relaxed whitespace-pre-line" style={{ color: '#4b5563' }}>{pet.bite_history}</p>
          </div>
        )}
      </div>

      <p className="text-xs mt-4" style={{ color: '#6b7280' }}>
        this summary was written by AI from the shelter's notes and may miss something. please read the full notes before you decide.
      </p>
      {pet.external_url && (
        <a href={pet.external_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-bold mt-1" style={{ color: '#b1511d' }}>
          <ExternalLink className="w-3.5 h-3.5" /> full shelter notes
        </a>
      )}
    </div>
  );
}
