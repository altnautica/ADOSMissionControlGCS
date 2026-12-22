"use client";

/**
 * @module layout/LocaleGroup
 * @description Loads the strings of a screen before it renders. `withLocale`
 * is for a screen that loads on demand: its code and its strings download
 * together. `LocaleGroup` is for a route, whose code is already there.
 * @license GPL-3.0-only
 */

import { Suspense, use, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import {
  getMessages,
  loadLocaleGroups,
  subscribeMessages,
  type LocaleGroup as Group,
} from "@/lib/i18n/messages";

/**
 * Hands the loaded strings to what it wraps. On the server the provider at the
 * root has already rendered when a group arrives, so a screen that waited for
 * one needs a provider of its own.
 */
function LoadedMessagesProvider({ children }: { children: ReactNode }) {
  const { locale, messages } = useSyncExternalStore(subscribeMessages, getMessages, getMessages);
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}

const loads = new Map<string, Promise<void>>();

/** One promise per set of groups, kept: `use` needs the same one every render. */
function groupsPromise(groups: readonly Group[]): Promise<void> {
  const key = groups.join();
  let promise = loads.get(key);
  if (!promise) {
    promise = loadLocaleGroups(groups);
    // A failed download is tried again when the screen is opened again.
    promise.catch(() => loads.delete(key));
    loads.set(key, promise);
  }
  return promise;
}

function WaitForGroups({ groups, children }: { groups: readonly Group[]; children: ReactNode }) {
  use(groupsPromise(groups));
  return <LoadedMessagesProvider>{children}</LoadedMessagesProvider>;
}

export function LocaleGroup({ groups, children }: { groups: readonly Group[]; children: ReactNode }) {
  return (
    <Suspense>
      <WaitForGroups groups={groups}>{children}</WaitForGroups>
    </Suspense>
  );
}

/**
 * A `next/dynamic` loader that also loads the screen's strings:
 * `dynamic(withLocale(["fc"], () => import("./Tab").then((m) => m.Tab)))`.
 */
export function withLocale<P extends object>(
  groups: readonly Group[],
  load: () => Promise<ComponentType<P>>,
): () => Promise<ComponentType<P>> {
  return async () => {
    const [Screen] = await Promise.all([load(), loadLocaleGroups(groups)]);
    return function LocalizedScreen(props: P) {
      return (
        <LoadedMessagesProvider>
          <Screen {...props} />
        </LoadedMessagesProvider>
      );
    };
  };
}
