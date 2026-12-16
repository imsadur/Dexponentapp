"use client";
/**
 * Edit profile: what a manager can still change on a live DTF: logo, description, investment thesis and
 * documents. Strategy and assets stay fixed after deployment; fees have their own tab with LP protections.
 */
import { useState } from "react";
import { PencilSimple } from "@phosphor-icons/react";
import { logActivity } from "@/domain/manager-activity";
import type { Farm } from "@/domain/strategy";
import { deleteDocFile, docKey } from "./doc-store";
import { useApp } from "./provider";
import { Modal } from "./ui";
import { DESCRIPTION_MAX, DescriptionField, DocumentsField, LogoField, ThesisField, thesisError } from "./wizard-steps";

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

function ProfileEditor({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const app = useApp();
  const [draft, setDraft] = useState<Farm>(farm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const change = (patch: Partial<Farm>) => setDraft((d) => ({ ...d, ...patch }));
  const description = String(draft.values.description ?? "");
  const thesis = String(draft.values.thesis ?? "");
  const dirty =
    draft.icon !== farm.icon ||
    description !== String(farm.values.description ?? "") ||
    thesis !== String(farm.values.thesis ?? "") ||
    JSON.stringify(draft.documents ?? []) !== JSON.stringify(farm.documents ?? []);

  /** Closing without saving removes files uploaded in this dialog. */
  const cancel = () => {
    const before = docIds(farm);
    for (const id of docIds(draft)) if (!before.has(id)) deleteDocFile(docKey(farm.id, id)).catch(() => undefined);
    onClose();
  };

  const save = () => {
    const text = description.trim();
    if (!text) return setErrors({ description: "Add a short description for LPs." });
    if (text.length > DESCRIPTION_MAX) return setErrors({ description: `Use ${DESCRIPTION_MAX} characters or fewer.` });
    const thesisProblem = thesisError(thesis);
    if (thesisProblem) return setErrors({ thesis: thesisProblem });
    // Files removed in the dialog are deleted only now that the change is saved.
    const kept = docIds(draft);
    for (const id of docIds(farm)) if (!kept.has(id)) deleteDocFile(docKey(farm.id, id)).catch(() => undefined);
    const changed = [
      draft.icon !== farm.icon && "logo",
      text !== String(farm.values.description ?? "").trim() && "description",
      thesis !== String(farm.values.thesis ?? "") && "thesis",
      JSON.stringify(draft.documents ?? []) !== JSON.stringify(farm.documents ?? []) && "documents",
    ].filter(Boolean);
    const next: Farm = { ...farm, icon: draft.icon, documents: draft.documents, values: { ...farm.values, description: text, thesis } };
    app.saveFarm(logActivity(next, { kind: "profile", title: "Profile updated", detail: changed.join(", ") }));
    onClose();
  };

  return (
    <Modal title="Edit profile" onClose={cancel} className="profile-editor">
      <p className="profile-editor-sub">LPs see these on the DTF page. Strategy and assets can&apos;t change after launch; fees are managed in the Fees tab.</p>
      <div className="profile-editor-body">
        <LogoField farm={draft} t={{ id: farm.templateId }} error={errors.artwork} setErrors={setErrors} change={change} />
        <DescriptionField value={description} error={errors.description} onChange={(v) => change({ values: { ...draft.values, description: v } })} />
        <ThesisField farm={draft} value={thesis} error={errors.thesis} onChange={(html) => setDraft((d) => ({ ...d, values: { ...d.values, thesis: html } }))} change={change} />
        <DocumentsField farm={draft} error={errors.documents} setErrors={setErrors} change={change} keepFiles />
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
