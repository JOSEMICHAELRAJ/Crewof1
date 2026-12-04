"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, notifyInboxChanged } from "@/lib/ui/api";
import { cx } from "@/lib/ui/format";
import { LEVELS, STARTING_SCORE, TRUST_DELTAS } from "@/lib/ui/levels";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { Avatar, Button, Card, Field, Input, Page, PageHeader } from "@/components/ui/primitives";
import { LevelBadge, TrustMeter } from "@/components/domain/trust";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function NewClientPage() {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", company: "" });
  const [errors, setErrors] = useState<{ name?: string; email?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!form.name.trim()) errs.name = "Name is required";
    if (!form.email.trim()) errs.email = "Email is required";
    else if (!EMAIL_RE.test(form.email.trim())) errs.email = "That doesn't look like an email address";
    setErrors(errs);
    if (errs.name || errs.email) return;

    setSaving(true);
    try {
      const c = await api<{ id: string }>("/api/clients", {
        method: "POST",
        json: { name: form.name.trim(), email: form.email.trim(), company: form.company.trim() || undefined },
      });
      toast.push({ tone: "success", title: `${form.name.trim()} added`, body: "Starting in observe-only mode." });
      notifyInboxChanged();
      router.push(`/clients/${c.id}`);
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setSaving(false);
    }
  }

  const previewName = form.name.trim() || "New client";

  return (
    <Page width="medium">
      <PageHeader back={{ href: "/", label: "Overview" }} eyebrow="New relationship" title="Add a client"
        subtitle="Collect starts cautious. It drafts every message for your approval, then earns autonomy as you approve." />

      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6 items-start">
        <Card className="p-6">
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <Field label="Name" error={errors.name}>
              {(p) => <Input {...p} autoFocus autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Anjali Menon" />}
            </Field>
            <Field label="Email" error={errors.email} hint="Where reminders and replies are sent.">
              {(p) => <Input {...p} type="email" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="anjali@studio.com" />}
            </Field>
            <Field label="Company" optional>
              {(p) => <Input {...p} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Acme Studio" />}
            </Field>

            {errors.form && (
              <p role="alert" className="flex items-center gap-2 text-sm rounded-lg px-3 py-2.5 bg-danger-soft text-ink">
                <Icon name="alert" size={15} className="text-danger" />{errors.form}
              </p>
            )}

            <div className="flex items-center gap-3 pt-1">
              <Button type="submit" size="lg" loading={saving} icon="plus">Create client</Button>
              <Button variant="ghost" size="lg" onClick={() => router.back()}>Cancel</Button>
            </div>
          </form>
        </Card>

        {/* live preview */}
        <aside aria-label="Preview" className="flex flex-col gap-4">
          <Card className="p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3 mb-3">Preview</p>
            <div className="flex items-center gap-3">
              <Avatar name={previewName} size={40} />
              <div className="min-w-0">
                <p className={cx("font-semibold truncate", form.name.trim() ? "text-ink" : "text-ink-3")}>{previewName}</p>
                <p className="text-[13px] text-ink-3 truncate">{form.company.trim() || form.email.trim() || "—"}</p>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-line">
              <div className="flex items-center justify-between mb-2">
                <LevelBadge level={0} />
                <span className="text-sm font-semibold tabular">{STARTING_SCORE}<span className="text-xs text-ink-3 font-normal">/100</span></span>
              </div>
              <TrustMeter score={STARTING_SCORE} level={0} showLabels />
            </div>
          </Card>

          <Card className="p-5 bg-accent-soft border-transparent shadow-none">
            <p className="text-[13px] font-semibold text-ink mb-2 flex items-center gap-1.5"><Icon name="ladder" size={14} className="text-accent" />How they&rsquo;ll earn trust</p>
            <ul className="flex flex-col gap-1.5 text-[13px] text-ink-2">
              <li>Each unedited approval adds <b className="text-ink">+{TRUST_DELTAS.APPROVED_UNEDITED}</b></li>
              <li>At <b className="text-ink">{LEVELS[1].min}</b>: routine reminders send themselves</li>
              <li>At <b className="text-ink">{LEVELS[2].min}</b>: the agent negotiates within your limits</li>
            </ul>
          </Card>
        </aside>
      </div>
    </Page>
  );
}
