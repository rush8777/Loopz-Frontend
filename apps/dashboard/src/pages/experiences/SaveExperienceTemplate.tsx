import { useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label } from "@movcues/ui";
import { saveExperienceTemplate, setDefaultExperienceTemplate } from "../../api/experiences";
import type { Experience } from "../../types/experiences";

export function SaveExperienceTemplate({ orgId, siteId, experience, stepId, open, onOpenChange }: {
  orgId: string; siteId: string; experience: Experience; stepId?: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<string>();
  const [isDefault, setIsDefault] = useState(false);
  const version = experience.draftVersion ?? experience.publishedVersion;
  async function save() {
    if (!version || !name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { template } = await saveExperienceTemplate(orgId, siteId, experience.id, {
        name: name.trim(), versionId: version.id, revision: version.revision, retainCopy: true, stepId,
      });
      setSaved(template.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The template couldn't be saved.");
    } finally { setBusy(false); }
  }
  async function makeDefault() {
    if (!saved || busy) return;
    setBusy(true);
    setError("");
    try {
      await setDefaultExperienceTemplate(orgId, siteId, saved, true);
      setIsDefault(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not set the default template.");
    } finally { setBusy(false); }
  }
  function close(next: boolean) {
    if (busy) return;
    if (!next) { setName(""); setError(""); setSaved(undefined); setIsDefault(false); }
    onOpenChange(next);
  }
  return <Dialog open={open} onOpenChange={close}>
    <DialogContent>
      <DialogHeader><DialogTitle>Save as template</DialogTitle>
        <DialogDescription>Reuse this design and its content in a new experience.</DialogDescription>
      </DialogHeader>
      {saved ? <p role="status" className="text-sm">{isDefault ? "Default template set." : "Template saved."}</p> : <form className="space-y-4" onSubmit={event => { event.preventDefault(); void save(); }}>
        <Label className="grid gap-2">Template name<Input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)}/></Label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="submit" disabled={busy || !name.trim() || !version}>{busy ? "Saving…" : "Save template"}</Button></DialogFooter>
      </form>}
      {saved && <>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          {!isDefault && <Button variant="outline" disabled={busy} onClick={() => void makeDefault()}>Set as default template</Button>}
          <Button disabled={busy} onClick={() => close(false)}>Done</Button>
        </DialogFooter>
      </>}
    </DialogContent>
  </Dialog>;
}
