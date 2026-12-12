"use client";
import { useEffect, useState } from "react";
import { Page, PageTitle } from "@/app/components/ds/Section";
import { Button } from "@/app/components/ds/Button";
import { Sheet } from "@/app/components/ds/Sheet";
import { toast } from "@/app/components/ds/Toast";
import { UserAvatar } from "@/app/components/ds/UserAvatar";
import { saveName, useName } from "@/app/lib/profile";
import { resetAccount } from "@/app/lib/local-account";
import { ACCOUNT_CHANGED } from "@/app/lib/api";

/** A group of rows under a heading, divided by hairlines; no boxes. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-xl font-semibold tracking-tight mb-1">{title}</h2>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

/** The name, with Save inside its field. Saving it empty removes it. */
function NameSetting() {
  const name = useName();
  const [draft, setDraft] = useState("");
  useEffect(() => setDraft(name), [name]);
  const changed = draft.trim() !== name;
  return (
    <form
      className="py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed) return;
        try {
          saveName(draft.trim());
          toast.success({ title: draft.trim() ? "Name saved" : "Name removed" });
        } catch {
          toast.error({ title: "That didn't save. Try again." });
        }
      }}
    >
      <label htmlFor="displayName" className="block text-[15px] font-medium mb-2">
        Name
      </label>
      {/* One rounded field holding the avatar, the text and Save side by side. No absolute
          positioning: Button's tap-target class sets position: relative, which would win. */}
      <div className="flex items-center h-12 rounded-full bg-muted px-1.5 transition focus-within:bg-background focus-within:ring-2 focus-within:ring-brand/40">
        <UserAvatar name={name} size={36} />
        <input
          id="displayName"
          name="displayName"
          value={draft}
          maxLength={50}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          className="min-w-0 flex-1 h-full bg-transparent px-3 text-[15px] outline-none"
        />
        <Button type="submit" size="sm" disabled={!changed} className="shrink-0">
          Save
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Shown on your home page and menu.</p>
    </form>
  );
}

export default function SettingsPage() {
  const [confirm, setConfirm] = useState(false);
  const startOver = () => {
    setConfirm(false);
    try {
      resetAccount();
      window.dispatchEvent(new Event(ACCOUNT_CHANGED));
      toast.success({ title: "You're back to ₹2.5 lakh" });
    } catch {
      toast.error({ title: "That didn't work. Try again." });
    }
  };
  return (
    <Page className="max-w-xl">
      <PageTitle>Settings</PageTitle>
      <div className="space-y-12">
        <Group title="Profile">
          <NameSetting />
        </Group>
        <Group title="Practice money">
          <div className="py-4">
            <p className="text-[15px] font-medium">Saved in this browser</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Your cash, trades and watchlist are kept on this device only. Clearing this site&apos;s browser data deletes them.
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 py-4">
            <div className="min-w-0">
              <p className="text-[15px] font-medium">Start over</p>
              <p className="mt-1 text-sm text-muted-foreground">Back to ₹2.5 lakh with no holdings or orders.</p>
            </div>
            <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setConfirm(true)}>
              Start over
            </Button>
          </div>
        </Group>
      </div>

      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Start over?">
        <p className="text-muted-foreground">
          This deletes your holdings and order history, and can&apos;t be undone. Your watchlist and name stay.
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button variant="danger" className="flex-1" onClick={startOver}>
            Start over
          </Button>
        </div>
      </Sheet>
    </Page>
  );
}
