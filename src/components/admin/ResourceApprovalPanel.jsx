import { apiFetch } from '@/lib/apiFetch';
import { useState } from "react";
import { base44 } from '@/api/supabaseClient';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notifyUser } from '@/lib/notify';
import ResourceForm from "@/components/resources/ResourceForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Loader2, Check, X, ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export default function ResourceApprovalPanel() {
  const [expandedId, setExpandedId] = useState(null);
  const [denyingId, setDenyingId] = useState(null);
  const [denyalReason, setDenyalReason] = useState("");
  const [editingResource, setEditingResource] = useState(null);
  const [tab, setTab] = useState("pending");
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);

  const { data: resources = [], isLoading } = useQuery({
    queryKey: ["all_resources"],
    queryFn: () => base44.entities.Resource.list("-created_date", 200),
  });

  const pendingResources = resources.filter((r) => r.status === "pending");
  const approvedResources = resources.filter((r) => r.status === "approved");
  const displayedResources = tab === "pending" ? pendingResources : approvedResources;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["all_resources"] });
    queryClient.invalidateQueries({ queryKey: ["resources"] });
  };

  const handleApprove = async (resourceId) => {
    const resource = resources.find(r => r.id === resourceId);
    await base44.entities.Resource.update(resourceId, {
      status: "approved",
      approved_by_email: user?.email,
      approved_at: new Date().toISOString(),
    });
    if (resource?.submitted_by_email) {
      apiFetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: resource.submitted_by_email,
          subject: `Your resource "${resource.title}" has been approved!`,
          message: `Great news! Your resource submission "${resource.title}" has been approved and is now live on Every Pet Matters.`,
        }),
      }).catch(() => {});
      notifyUser({
        user_email: resource.submitted_by_email,
        type: 'resource_approved',
        title: `Your resource "${resource.title}" was approved!`,
        message: `Your submission is now live on the Resources page.`,
        action_url: '/Resources',
      });
    }
    invalidate();
  };

  const handleDeny = async (resourceId) => {
    if (!denyalReason.trim()) {
      alert("Please provide a reason for denial");
      return;
    }
    await base44.entities.Resource.update(resourceId, {
      status: "denied",
      denial_reason: denyalReason,
      approved_by_email: user?.email,
      approved_at: new Date().toISOString(),
    });
    invalidate();
    setDenyingId(null);
    setDenyalReason("");
  };

  const handleDelete = async (resourceId) => {
    if (!confirm("Delete this resource? This cannot be undone.")) return;
    await base44.entities.Resource.delete(resourceId);
    invalidate();
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-slate-800">resources</h3>
        <div className="flex gap-2">
          <button onClick={() => setTab("pending")} className={`px-3 py-1 rounded-lg text-sm font-medium ${tab === "pending" ? "bg-amber-100 text-amber-700" : "text-slate-500 hover:bg-slate-100"}`}>
            pending <span className="ml-1 font-bold">{pendingResources.length}</span>
          </button>
          <button onClick={() => setTab("approved")} className={`px-3 py-1 rounded-lg text-sm font-medium ${tab === "approved" ? "bg-emerald-100 text-emerald-700" : "text-slate-500 hover:bg-slate-100"}`}>
            approved <span className="ml-1 font-bold">{approvedResources.length}</span>
          </button>
        </div>
      </div>

      {displayedResources.length === 0 ? (
        <div className="text-center py-8 text-slate-500">
          no {tab} resources
        </div>
      ) : (
        <div className="space-y-2">
          {displayedResources.map((resource) => (
            <div key={resource.id} className="bg-white rounded-lg border border-slate-200">
              {/* Header */}
              <button
                onClick={() => setExpandedId(expandedId === resource.id ? null : resource.id)}
                className="w-full p-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
              >
                <div className="flex-1 text-left">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-slate-800">{resource.title}</span>
                    <Badge className="text-xs bg-slate-100 text-slate-600 capitalize">
                      {resource.category}
                    </Badge>
                  </div>
                  <p className="text-sm text-slate-500">
                    submitted by {resource.submitted_by_name} ({resource.submitted_by_email})
                  </p>
                </div>
                {expandedId === resource.id ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {/* Expanded Details */}
              {expandedId === resource.id && (
                <div className="border-t border-slate-200 p-4 bg-slate-50 space-y-3">
                  {(resource.photo_url || resource.image_url) && (
                    <img
                      src={resource.photo_url || resource.image_url}
                      alt={resource.title}
                      className="w-full h-40 object-cover rounded-lg"
                    />
                  )}

                  {resource.summary && (
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">summary</p>
                      <p className="text-sm text-slate-700">{resource.summary}</p>
                    </div>
                  )}

                  {resource.content && (
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">content preview</p>
                      <p className="text-sm text-slate-700 line-clamp-3">{resource.content}</p>
                    </div>
                  )}

                  {resource.org_name && (
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">organization</p>
                      <p className="text-sm text-slate-700">{resource.org_name}</p>
                      {resource.org_address && (
                        <p className="text-xs text-slate-600">
                          {resource.org_address}
                          {resource.org_city && `, ${resource.org_city}`}
                          {resource.org_state && ` ${resource.org_state}`}
                        </p>
                      )}
                    </div>
                  )}

                  {resource.group_url && (
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">group link</p>
                      <a
                        href={resource.group_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-blue-600 hover:underline"
                      >
                        {resource.group_url}
                      </a>
                    </div>
                  )}

                  {resource.tags?.length > 0 && (
                    <div>
                      <p className="text-xs text-slate-500 font-medium mb-1">tags</p>
                      <div className="flex flex-wrap gap-1">
                        {resource.tags.map((tag) => (
                          <Badge key={tag} className="bg-blue-100 text-blue-700 text-xs">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                    {resource.status === "pending" && (
                      <>
                        <Button onClick={() => handleApprove(resource.id)} size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                          <Check className="w-3.5 h-3.5 mr-1" /> approve
                        </Button>
                        <Button onClick={() => setDenyingId(resource.id)} size="sm" variant="outline" className="text-red-600 hover:bg-red-50">
                          <X className="w-3.5 h-3.5 mr-1" /> deny
                        </Button>
                      </>
                    )}
                    <Button onClick={() => setEditingResource(resource)} size="sm" variant="outline" className="text-slate-600">
                      <Pencil className="w-3.5 h-3.5 mr-1" /> edit
                    </Button>
                    <Button onClick={() => handleDelete(resource.id)} size="sm" variant="outline" className="text-red-600 hover:bg-red-50 ml-auto">
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> delete
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Denial Dialog */}
      <Dialog open={!!denyingId} onOpenChange={() => setDenyingId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>deny resource</DialogTitle>
            <DialogDescription>
              provide a reason for denying this resource submission
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea
              value={denyalReason}
              onChange={(e) => setDenyalReason(e.target.value)}
              placeholder="explain why this resource is being denied..."
              className="h-24 resize-none"
            />
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => {
                  setDenyingId(null);
                  setDenyalReason("");
                }}
              >
                cancel
              </Button>
              <Button
                onClick={() => handleDeny(denyingId)}
                className="bg-red-600 hover:bg-red-700"
              >
                confirm denial
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {editingResource && (
        <ResourceForm
          existing={editingResource}
          onClose={() => setEditingResource(null)}
          onSaved={() => { setEditingResource(null); invalidate(); }}
        />
      )}
    </div>
  );
}