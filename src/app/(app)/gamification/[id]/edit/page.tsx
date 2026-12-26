"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import GamificationWizard from "@/components/gamification/GamificationWizard";
import type { SpinCampaignConfig } from "@/lib/gamification-shared";

export default function EditGamificationPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [config, setConfig] = useState<SpinCampaignConfig | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void (async () => {
      try {
        const res = await fetch(`/api/gamification/${encodeURIComponent(id)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data.campaign) {
          setError(data.error || "Could not load gamification campaign.");
          return;
        }
        setName(data.campaign.name || "");
        setConfig(data.campaign.config as SpinCampaignConfig);
      } catch {
        if (active) setError("Network error while loading campaign.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="jelly-studio-canvas flex min-h-[320px] items-center justify-center">
        <div className="jelly-pill jelly-pill-sans inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-[#240B52]">
          <RefreshCw className="h-4 w-4 animate-spin text-violet-600" />
          Loading game configuration...
        </div>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="jelly-studio-canvas space-y-4">
        <div className="jelly-card-rose flex items-center gap-2 rounded-2xl p-4 text-xs font-bold text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error || "Gamification campaign not found."}</span>
        </div>
        <Link
          href="/gamification"
          className="jelly-pill jelly-pill-sans inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Gamification Hub
        </Link>
      </div>
    );
  }

  return (
    <GamificationWizard
      mode="edit"
      campaignId={id}
      initialName={name}
      initialConfig={config}
    />
  );
}
