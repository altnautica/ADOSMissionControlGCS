"use client";

/**
 * @module fc/shared/UnsavedChangesDialog
 * @description The one question asked before leaving a page with edits that
 * are not on the vehicle: Save, Discard or Stay. Mounted once in the shell. It
 * also catches the route changes that no page can see coming: a click on an
 * in-app link and the browser's back button.
 * @license GPL-3.0-only
 */

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { guardLeave, panelsSaving, useDirtyPanelsStore } from "@/stores/dirty-panels-store";

/** The in-app path a plain left click on a link would open, or null. */
function linkTarget(e: MouseEvent): string | null {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return null;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Hold route changes behind {@link guardLeave} while a page has unsaved edits. */
function useRouteGuard() {
  const router = useRouter();
  const dirty = useDirtyPanelsStore((s) => s.panels.size > 0);
  useEffect(() => {
    if (!dirty) return;
    const here = { state: window.history.state as unknown, url: window.location.href };
    const onClick = (e: MouseEvent) => {
      const path = linkTarget(e);
      if (path === null) return;
      e.preventDefault();
      e.stopPropagation();
      guardLeave(() => router.push(path));
    };
    const onPopState = (e: PopStateEvent) => {
      if (new URL(here.url).pathname === window.location.pathname) return;
      // The browser has already moved; put this page back and ask first.
      e.stopImmediatePropagation();
      const target = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      window.history.pushState(here.state, "", here.url);
      guardLeave(() => router.push(target));
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState, true);
    };
  }, [dirty, router]);
}

export function UnsavedChangesDialog() {
  useRouteGuard();
  const t = useTranslations("panelCommit.unsavedDialog");
  const open = useDirtyPanelsStore((s) => s.pendingLeave !== null);
  const saving = useDirtyPanelsStore((s) => s.saving);
  // The page's own Save may still run: it finishes, or it fails and the
  // question stands. Meanwhile the edits are neither dropped nor sent twice.
  const busy = useDirtyPanelsStore(panelsSaving) || saving;
  const saveError = useDirtyPanelsStore((s) => s.saveError);
  const count = useDirtyPanelsStore((s) => {
    let total = 0;
    for (const panel of s.panels.values()) total += panel.count;
    return total;
  });
  const { stay, discardAndLeave, saveAndLeave } = useDirtyPanelsStore.getState();
  const stayRef = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      open={open}
      onClose={stay}
      title={t("title")}
      role="alertdialog"
      initialFocusRef={stayRef}
      size="sm"
      closeBlocked={saving}
      footer={
        <>
          <Button ref={stayRef} variant="ghost" size="sm" onClick={stay} disabled={saving}>
            {t("stay")}
          </Button>
          <Button variant="danger" size="sm" onClick={discardAndLeave} disabled={busy}>
            {t("discard")}
          </Button>
          <Button variant="primary" size="sm" onClick={() => void saveAndLeave()} loading={busy}>
            {t("save")}
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">{t("message", { count })}</p>
      {saveError !== null && (
        <p role="alert" className="mt-2 text-xs text-status-error">
          {saveError || t("saveFailed")}
        </p>
      )}
    </Modal>
  );
}
