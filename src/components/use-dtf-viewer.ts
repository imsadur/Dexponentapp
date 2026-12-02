"use client";
import { useMemo } from "react";
import { isValidInviteEmail, type DtfViewer } from "@/domain/dtf";
import { useApp } from "./provider";

/** Who is looking: the DTFs their wallet manages and the emails they're signed in with. */
export function useDtfViewer(): DtfViewer {
  const app = useApp();
  return useMemo(
    () => ({
      ownedFarmIds: new Set(app.myFarms.map((f) => f.id)),
      emails: [app.session?.identifier ?? "", app.userProfile.email].filter((e) => isValidInviteEmail(e)).map((e) => e.toLowerCase()),
    }),
    [app.myFarms, app.session, app.userProfile.email],
  );
}
