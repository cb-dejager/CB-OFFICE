"use client";

import { useCallback, useEffect, useState } from "react";
import { useAppUser } from "@/components/auth/app-session";
import { EMPTY_PROFILE, profileRepository, SAMPLE_PROFILE, type Profile } from "@/lib/profile/repository";

interface ProfileState {
  profile: Profile;
  isSample: boolean;
  status: "loading" | "ready";
  storageError: boolean;
}

/** Personal profile is encrypted on the server; legacy browser data is migrated on read. */
export function useProfile() {
  const user = useAppUser();
  const id = user?.id;
  const name = user?.name;
  const email = user?.email;
  const [state, setState] = useState<ProfileState>({
    profile: EMPTY_PROFILE,
    isSample: false,
    status: "loading",
    storageError: false,
  });

  useEffect(() => {
    let active = true;
    if (id && email) {
      profileRepository.get(id, email).then((stored) => {
        if (!active) return;
        const demo = email.toLowerCase() === "demo@postai.app";
        const initial = demo ? SAMPLE_PROFILE : { ...EMPTY_PROFILE, fullName: name ?? "", email };
        setState({ profile: stored ?? initial, isSample: demo && !stored, status: "ready", storageError: false });
      }).catch(() => {
        if (!active) return;
        const demo = email.toLowerCase() === "demo@postai.app";
        const initial = demo ? SAMPLE_PROFILE : { ...EMPTY_PROFILE, fullName: name ?? "", email };
        setState({ profile: initial, isSample: demo, status: "ready", storageError: true });
      });
    }
    return () => { active = false; };
  }, [id, email, name]);

  const save = useCallback(async (next: Profile) => {
    if (!id || !email) throw new Error("Missing session");
    const storage = await profileRepository.save(id, email, next);
    setState({ profile: next, isSample: false, status: "ready", storageError: false });
    return storage;
  }, [id, email]);

  const reset = useCallback(async () => {
    if (!id || !email) throw new Error("Missing session");
    await profileRepository.clear(id, email);
    setState({ profile: EMPTY_PROFILE, isSample: false, status: "ready", storageError: false });
  }, [id, email]);

  return { ...state, save, reset };
}
