"use client";

import { useEffect } from "react";
import { profileRepository } from "@/lib/profile/repository";

/** Runs a one-time legacy profile migration after a verified account session. */
export function ProfileStorageMigration({ userId, email }: { userId: string; email: string }) {
  useEffect(() => {
    void profileRepository.get(userId, email).catch(() => {
      // Keep any legacy browser copy intact if the encrypted server migration fails.
    });
  }, [userId, email]);

  return null;
}
