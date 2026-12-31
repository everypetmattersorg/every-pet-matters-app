import PostOpportunityForm from '@/components/volunteer/PostOpportunityForm';
import { apiFetch } from '@/lib/apiFetch';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/api/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { UserPlus, Mail, CheckCircle, XCircle, Clock, Users, Send } from 'lucide-react';
import { notifyUser } from '@/lib/notify';

const STATUS_CONFIG = {
  pending:  { label: 'Pending',  color: 'bg-yellow-100 text-yellow-800', icon: Clock },
  invited:  { label: 'Invited',  color: 'bg-blue-100 text-blue-800',    icon: Mail },
  approved: { label: 'Active',   color: 'bg-green-100 text-green-800',  icon: CheckCircle },
  declined: { label: 'Declined', color: 'bg-red-100 text-red-800',      icon: XCircle },
};

export default function VolunteerManagementTab({ rescueEmail, rescueName }) {
  const qc = useQueryClient();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [sending, setSending] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [posting, setPosting] = useState(false);

  const { data: volunteers = [], isLoading } = useQuery({
    queryKey: ['volunteerApplications', rescueEmail],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('volunteer_applications')
        .select('*')
        .eq('rescue_email', rescueEmail)
        .order('created_date', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!rescueEmail,
  });

  const { mutate: updateStatus } = useMutation({
    mutationFn: async ({ id, status, volunteer: _v }) => {
      const patch = { status, updated_date: new Date().toISOString() };
      if (status === 'approved') patch.approved_at = new Date().toISOString();
      if (status === 'declined') patch.responded_at = new Date().toISOString();
      const { error } = await supabase.from('volunteer_applications').update(patch).eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_, { status, volunteer }) => {
      qc.invalidateQueries({ queryKey: ['volunteerApplications', rescueEmail] });
      toast.success(status === 'approved' ? 'Volunteer approved!' : 'Application declined.');
      if (volunteer?.volunteer_email) {
        notifyUser({
          user_email: volunteer.volunteer_email,
          type: status === 'approved' ? 'volunteer_approved' : 'volunteer_declined',
          title: status === 'approved'
            ? `You've been approved as a volunteer with ${rescueName || 'the rescue'}!`
            : `Volunteer application update from ${rescueName || 'the rescue'}`,
          message: status === 'approved'
            ? `Your volunteer application has been approved. You're now listed on their team.`
            : `Your volunteer application was not accepted at this time.`,
          action_url: '/Volunteer',
        });
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const sendInvite = async () => {
    if (!inviteEmail.trim()) return;
    setSending(true);
    try {
      const res = await apiFetch('/api/volunteer-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invite_email: inviteEmail.trim(),
          rescue_email: rescueEmail,
          rescue_name: rescueName,
          role: inviteRole.trim() || null,
          invited_by: rescueEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Invitation sent to ${inviteEmail}`);
      setInviteEmail('');
      setInviteRole('');
      qc.invalidateQueries({ queryKey: ['volunteerApplications', rescueEmail] });
    } catch (err) {
      toast.error(err.message || 'Failed to send invite');
    } finally {
      setSending(false);
    }
  };

  const counts = {
    all: volunteers.length,
    pending: volunteers.filter(v => v.status === 'pending').length,
    approved: volunteers.filter(v => v.status === 'approved').length,
    invited: volunteers.filter(v => v.status === 'invited').length,
    declined: volunteers.filter(v => v.status === 'declined').length,
  };

  const filtered = statusFilter === 'all' ? volunteers : volunteers.filter(v => v.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Invite section */}
      <div className="border rounded-xl bg-white p-5 space-y-4">
        <div className="flex items-center gap-2 font-semibold text-slate-800">
          <UserPlus className="w-5 h-5 text-primary" /> Invite a volunteer by email
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Label className="text-xs mb-1 block">Email address</Label>
            <Input
              type="email"
              placeholder="volunteer@example.com"
              value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendInvite()}
            />
          </div>
          <div className="sm:w-48">
            <Label className="text-xs mb-1 block">Role (optional)</Label>
            <Input
              placeholder="e.g. Dog walker"
              value={inviteRole}
              onChange={e => setInviteRole(e.target.value)}
            />
          </div>
          <div className="sm:self-end">
            <Button
              onClick={sendInvite}
              disabled={sending || !inviteEmail.trim()}
              style={{ backgroundColor: 'var(--primary)', color: 'white' }}
              className="gap-2 w-full sm:w-auto"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Sending…' : 'Send Invite'}
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          They'll receive an email with a link to complete their volunteer profile. You'll still need to approve them before they appear on your rescue page.
        </p>
      </div>

      {/* Post an opportunity */}
      <div className="border rounded-xl bg-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-slate-800">Post a volunteer opportunity</p>
            <p className="text-xs text-muted-foreground">It appears on the volunteer page, where anyone can apply.</p>
          </div>
          {!posting && <Button variant="outline" onClick={() => setPosting(true)}>New opportunity</Button>}
        </div>
        {posting && (
          <PostOpportunityForm rescueEmail={rescueEmail} rescueName={rescueName || 'Every Pet Matters'}
            onClose={() => setPosting(false)} onSuccess={() => toast.success('Opportunity posted!')} />
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { key: 'approved', label: 'Active volunteers', color: 'text-green-700' },
          { key: 'pending',  label: 'Awaiting approval', color: 'text-yellow-700' },
          { key: 'invited',  label: 'Invite sent',        color: 'text-blue-700' },
          { key: 'declined', label: 'Declined',           color: 'text-red-700' },
        ].map(({ key, label, color }) => (
          <button
            key={key}
            onClick={() => setStatusFilter(statusFilter === key ? 'all' : key)}
            className={`border rounded-lg p-3 text-left hover:bg-slate-50 transition-colors ${statusFilter === key ? 'ring-2 ring-primary/40' : ''}`}
          >
            <p className={`text-2xl font-bold ${color}`}>{counts[key]}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </button>
        ))}
      </div>

      {/* Volunteer list */}
      <div className="border rounded-xl bg-white overflow-hidden">
        <div className="px-5 py-3 border-b flex items-center justify-between">
          <div className="flex items-center gap-2 font-medium text-slate-800">
            <Users className="w-4 h-4" />
            {statusFilter === 'all' ? 'All volunteers' : `${STATUS_CONFIG[statusFilter]?.label} volunteers`}
            <span className="text-muted-foreground text-sm font-normal">({filtered.length})</span>
          </div>
          {statusFilter !== 'all' && (
            <button onClick={() => setStatusFilter('all')} className="text-xs text-muted-foreground hover:text-foreground">
              Show all
            </button>
          )}
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground p-5">Loading…</p>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm space-y-1">
            <p className="text-3xl">🐾</p>
            <p>{statusFilter === 'all' ? 'No volunteers yet. Invite someone to get started.' : `No ${STATUS_CONFIG[statusFilter]?.label.toLowerCase()} volunteers.`}</p>
          </div>
        ) : (
          <ul className="divide-y">
            {filtered.map(v => {
              const cfg = STATUS_CONFIG[v.status] || STATUS_CONFIG.pending;
              const Icon = cfg.icon;
              return (
                <li key={v.id} className="px-5 py-4 flex items-center gap-4">
                  <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-sm font-bold text-primary">
                      {(v.volunteer_name || v.volunteer_email || '?')[0].toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-800 text-sm truncate">
                      {v.volunteer_name || <span className="text-muted-foreground italic">Name pending</span>}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{v.volunteer_email}</p>
                    {v.role && <p className="text-xs text-primary mt-0.5">{v.role}</p>}
                    {v.opportunity_title && <p className="text-xs text-slate-600 mt-0.5">applied for: {v.opportunity_title}</p>}
                    {v.cover_letter && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 italic">"{v.cover_letter}"</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge className={`${cfg.color} text-xs gap-1 border-0`}>
                      <Icon className="w-3 h-3" /> {cfg.label}
                    </Badge>
                    {v.status === 'pending' && (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => updateStatus({ id: v.id, status: 'approved', volunteer: v })}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() => updateStatus({ id: v.id, status: 'declined', volunteer: v })}
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                    {v.status === 'approved' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                        onClick={() => updateStatus({ id: v.id, status: 'declined', volunteer: v })}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
