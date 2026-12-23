"use client";
/**
 * Edit profile: what a manager can still change on a live DTF: logo, DTF thesis,
 * documents and videos. Strategy and assets stay fixed after deployment; fees have their own tab with LP protections.
 */
import { useState } from "react";
import { PencilSimple } from "@phosphor-icons/react";
import { logActivity } from "@/domain/manager-activity";
import type { Farm } from "@/domain/strategy";
import { deleteDocFile, docKey } from "./doc-store";
import { videoFileKey } from "@/domain/videos";
import { VideosField } from "./dtf-videos";
import { useApp } from "./provider";
import { Modal } from "./ui";
import { DocumentsField, LogoField, ThesisField, thesisError } from "./wizard-steps";
import { thesisOf, thesisSummary } from "@/domain/thesis";

export function EditProfileButton({ farm }: { farm: Farm }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button" onClick={() => setOpen(true)}>
        <PencilSimple size={16} /> Edit profile
      </button>
      {open && <ProfileEditor farm={farm} onClose={() => setOpen(false)} />}
    </>
  );
}

const docIds = (farm: Farm) => new Set((farm.documents ?? []).map((d) => d.id).filter((id): id is string => !!id));
/** Videos uploaded as files (links have nothing stored). */
const videoIds = (farm: Farm) => new Set((farm.videos ?? []).filter((v) => v.file).map((v) => v.id));
const sameVideos = (a: Farm, b: Farm) => JSON.stringify(a.videos ?? []) === JSON.stringify(b.videos ?? []);

function ProfileEditor({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const app = useApp();
  const [draft, setDraft] = useState<Farm>(farm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const change = (patch: Partial<Farm>) => setDraft((d) => ({ ...d, ...patch }));
  const thesis = thesisOf(draft.values);
  const dirty =
    draft.icon !== farm.icon ||
    thesis !== thesisOf(farm.values) ||
    JSON.stringify(draft.documents ?? []) !== JSON.stringify(farm.documents ?? []) ||
    !sameVideos(draft, farm);

  /** Closing without saving removes files uploaded in this dialog. */
  const cancel = () => {
    const before = docIds(farm);
    for (const id of docIds(draft)) if (!before.has(id)) deleteDocFile(docKey(farm.id, id)).catch(() => undefined);
    const beforeVideos = videoIds(farm);
    for (const id of videoIds(draft)) if (!beforeVideos.has(id)) deleteDocFile(videoFileKey(farm.id, id)).catch(() => undefined);
    onClose();
  };

  const save = () => {
    const thesisProblem = thesisError(thesis);
    if (thesisProblem) return setErrors({ thesis: thesisProblem });
    // Files removed in the dialog are deleted only now that the change is saved.
    const kept = docIds(draft);
    for (const id of docIds(farm)) if (!kept.has(id)) deleteDocFile(docKey(farm.id, id)).catch(() => undefined);
    const keptVideos = videoIds(draft);
    for (const id of videoIds(farm)) if (!keptVideos.has(id)) deleteDocFile(videoFileKey(farm.id, id)).catch(() => undefined);
    const changed = [
      draft.icon !== farm.icon && "logo",
      thesis !== thesisOf(farm.values) && "thesis",
      JSON.stringify(draft.documents ?? []) !== JSON.stringify(farm.documents ?? []) && "documents",
      !sameVideos(draft, farm) && "videos",
    ].filter(Boolean);
    const thesisChanged = thesis !== thesisOf(farm.values);
    const next: Farm = {
      ...farm,
      icon: draft.icon,
      documents: draft.documents,
      videos: draft.videos,
      // Subscribers see when the thesis last changed, on the DTF page.
      values: { ...farm.values, description: thesisSummary(thesis), thesis, ...(thesisChanged ? { thesisUpdatedAt: new Date().toISOString() } : {}) },
    };
    app.saveFarm(logActivity(next, { kind: "profile", title: "Profile updated", detail: changed.join(", ") }));
    onClose();
  };

  return (
    <Modal title="Edit profile" onClose={cancel} className="profile-editor">
      <p className="profile-editor-sub">Subscribers see these on the DTF page. Strategy and assets can&apos;t change after launch; fees are managed in the Fees tab.</p>
      <div className="profile-editor-body">
        <LogoField farm={draft} t={{ id: farm.templateId }} error={errors.artwork} setErrors={setErrors} change={change} />
        <ThesisField farm={draft} value={thesis} error={errors.thesis} onChange={(html) => setDraft((d) => ({ ...d, values: { ...d.values, thesis: html } }))} change={change} />
        <DocumentsField farm={draft} error={errors.documents} setErrors={setErrors} change={change} keepFiles />
        <VideosField farm={draft} change={change} />
      </div>
      <div className="modal-actions">
        <button type="button" className="button" onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="button primary" disabled={!dirty} onClick={save}>
          Save changes
        </button>
      </div>
    </Modal>
  );
}
