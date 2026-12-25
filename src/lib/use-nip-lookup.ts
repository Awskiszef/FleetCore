import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { CompanyLookup } from "@/types/models";

export function useNipLookup() {
  const [isFetchingNip, setIsFetchingNip] = useState(false);
  const [source, setSource] = useState<CompanyLookup | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  function cancelLookup() {
    request.current?.abort();
    request.current = null;
    setSource(null);
    setIsFetchingNip(false);
  }

  async function lookup(raw: string, apply: (data: CompanyLookup, nip: string) => void) {
    const nip = raw.trim().replace(/^PL/i, "").replace(/[\s-]/g, "");
    if (!/^\d{10}$/.test(nip)) {
      toast.error("Wprowadź prawidłowy 10-cyfrowy numer NIP.");
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setIsFetchingNip(true);
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "/api"}/customers/fetch-nip/${nip}`,
        { signal: controller.signal },
      );
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        toast.error(data.message || "Nie udało się pobrać danych firmy.");
        return;
      }
      const result: CompanyLookup = data;
      setSource(result);
      apply(result, nip);
      const source = { gus: "GUS", mf: "MF / KRS", vies: "EU VIES" }[result.source];
      toast.success(`Dane firmy pobrane z ${source}.`);
    } catch {
      if (!controller.signal.aborted) toast.error("Błąd połączenia podczas pobierania danych firmy.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setIsFetchingNip(false);
      }
    }
  }

  return { lookup, cancelLookup, isFetchingNip, source };
}
