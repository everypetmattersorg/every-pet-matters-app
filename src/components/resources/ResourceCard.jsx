import { BookOpen, Building2, Users, Globe, ExternalLink, MapPin, Phone, Pencil, Trash2 } from "lucide-react";

const PLATFORM_COLORS = {
  facebook: 'bg-blue-100 text-blue-700',
  nextdoor: 'bg-green-100 text-green-700',
  reddit: 'bg-orange-100 text-orange-700',
  discord: 'bg-indigo-100 text-indigo-700',
  slack: 'bg-purple-100 text-purple-700',
  other: 'bg-slate-100 text-slate-600',
};

const ICON_BY_CATEGORY = {
  article: BookOpen,
  organization: Building2,
  social_group: Users,
  website: Globe,
};

const ICON_COLOR_BY_CATEGORY = {
  article: 'bg-violet-50 text-violet-500',
  organization: 'bg-emerald-50 text-emerald-500',
  social_group: 'bg-blue-50 text-blue-500',
  website: 'bg-orange-50 text-orange-500',
};

export default function ResourceCard({ resource, onClick, onEdit, onDelete }) {
  const Icon = ICON_BY_CATEGORY[resource.category] || Globe;
  const iconColor = ICON_COLOR_BY_CATEGORY[resource.category] || 'bg-slate-100 text-slate-500';

  const actionUrl = resource.url || resource.group_url || resource.org_website;
  const actionLabel =
    resource.category === 'social_group' ? 'join group' :
    resource.category === 'organization' ? 'visit website' :
    resource.category === 'article' ? 'read article' :
    'visit site';

  const subtitle =
    resource.category === 'website' && resource.url
      ? resource.url.replace(/^https?:\/\//, '').replace(/\/$/, '')
      : resource.category === 'social_group' && resource.group_platform
      ? resource.group_platform
      : resource.category === 'organization' && (resource.org_city || resource.org_state)
      ? [resource.org_city, resource.org_state].filter(Boolean).join(', ')
      : resource.author_name || null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col gap-3 hover:shadow-md transition-shadow">
      {/* Header: icon + title + subtitle */}
      <div className="flex items-start gap-3">
        {resource.photo_url ? (
          <img src={resource.photo_url} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0 border border-slate-100" />
        ) : (
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${iconColor}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`font-semibold text-slate-800 text-sm leading-snug ${onClick ? 'cursor-pointer hover:text-primary' : ''}`}
              onClick={onClick}
            >
              {resource.title}
            </h3>
            {resource.category === 'social_group' && resource.group_platform && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize flex-shrink-0 ${PLATFORM_COLORS[resource.group_platform] || PLATFORM_COLORS.other}`}>
                {resource.group_platform}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-slate-400 truncate mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>

      {/* Summary */}
      {resource.summary && (
        <p className="text-xs text-slate-500 leading-relaxed">{resource.summary}</p>
      )}

      {/* Org-specific details */}
      {resource.category === 'organization' && (
        <div className="space-y-1 text-xs text-slate-500">
          {resource.org_address && (
            <div className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{resource.org_address}{resource.org_city ? `, ${resource.org_city}` : ''}{resource.org_state ? `, ${resource.org_state}` : ''}</span>
            </div>
          )}
          {resource.org_phone && (
            <div className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{resource.org_phone}</span>
            </div>
          )}
        </div>
      )}

      {/* Services (org) */}
      {resource.category === 'organization' && resource.org_services?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {resource.org_services.map(s => (
            <span key={s} className="text-xs px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-full">{s}</span>
          ))}
        </div>
      )}

      {/* Member count (social group) */}
      {resource.category === 'social_group' && resource.group_member_count && (
        <p className="text-xs text-slate-400 flex items-center gap-1">
          <Users className="w-3 h-3" /> ~{Number(resource.group_member_count).toLocaleString()} members
        </p>
      )}

      {/* Tags */}
      {resource.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {resource.tags.map(tag => (
            <span key={tag} className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">{tag}</span>
          ))}
        </div>
      )}

      {/* Footer: action link + edit/delete */}
      <div className="mt-auto flex items-center gap-2 flex-wrap">
        {actionUrl && (
          <a
            href={actionUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white px-3 py-1.5 rounded-lg"
            style={{ backgroundColor: '#b1511d' }}
          >
            <ExternalLink className="w-3.5 h-3.5" /> {actionLabel}
          </a>
        )}
        {!actionUrl && onClick && (
          <button
            onClick={onClick}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white px-3 py-1.5 rounded-lg"
            style={{ backgroundColor: '#b1511d' }}
          >
            {actionLabel}
          </button>
        )}
        {(onEdit || onDelete) && (
          <div className="ml-auto flex gap-1">
            {onEdit && (
              <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {onDelete && (
              <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
