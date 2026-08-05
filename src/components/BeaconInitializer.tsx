"use client";

import { useEffect } from "react";
import { initBeacon } from "@/lib/beacon";

export function BeaconInitializer() {
  useEffect(() => {
    // Fire and forget - never await or block
    initBeacon();
  }, []);

  return null;
}
