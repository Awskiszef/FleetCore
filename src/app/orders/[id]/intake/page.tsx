"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Save,
  CheckCircle2,
  Download,
  Lock,
  Camera,
  Image as ImageIcon,
  X,
  Loader2,
  ZoomIn,
  ShieldAlert,
} from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { downloadAuthenticatedFile } from "@/lib/download-auth-file";
import { useAuth } from "@/contexts/AuthContext";

interface IntakeAttachment {
  id: string;
  originalFileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

interface IntakeRecord {
  id: string;
  mileage?: number | null;
  fuelLevel?: number | null;
  damages?: string | null;
  equipment?: string | null;
  createdAt: string;
  createdByUser?: { fullName?: string | null } | null;
  attachments?: IntakeAttachment[];
}

interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const MAX_PHOTOS = 12;
const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function IntakeProtocolPage() {
  const params = useParams();
  const { user } = useAuth();
  const canCreate =
    user?.role === "OWNER" ||
    user?.role === "ADMIN" ||
    user?.role === "RECEPTIONIST";

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [intake, setIntake] = useState<IntakeRecord | null>(null);
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [lightbox, setLightbox] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stagedPhotosRef = useRef<StagedPhoto[]>([]);

  useEffect(() => {
    stagedPhotosRef.current = stagedPhotos;
  }, [stagedPhotos]);

  const [formData, setFormData] = useState({
    mileage: "",
    fuelLevel: "50",
    damages: "",
    equipment: "",
  });

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/api";

  useEffect(() => {
    return () => {
      for (const item of stagedPhotosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const fetchIntake = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${baseUrl}/intakes/repair-order/${params.id}`);
      if (!res.ok) {
        if (res.status === 404) {
          setIntake(null);
          return;
        }
        throw new Error(`Nie udało się pobrać protokołu: HTTP ${res.status}`);
      }

      const responseText = await res.text();
      if (!responseText.trim()) {
        setIntake(null);
        return;
      }

      const data = JSON.parse(responseText);
      if (!data || !data.id) {
        setIntake(null);
        return;
      }

      setIntake(data);
      setFormData({
        mileage:
          data.mileage !== null && data.mileage !== undefined
            ? String(data.mileage)
            : "",
        fuelLevel:
          data.fuelLevel !== null && data.fuelLevel !== undefined
            ? String(data.fuelLevel)
            : "50",
        damages: data.damages || "",
        equipment: data.equipment || "",
      });
    } catch (error) {
      console.error("Failed to fetch intake:", error);
      setIntake(null);
      toast.error("Nie udało się pobrać protokołu przyjęcia.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadIntake = async () => {
      try {
        const res = await fetch(`${baseUrl}/intakes/repair-order/${params.id}`);
        if (!active) return;
        if (!res.ok) {
          if (res.status === 404) {
            setIntake(null);
            return;
          }
          throw new Error(`Nie udało się pobrać protokołu: HTTP ${res.status}`);
        }

        const responseText = await res.text();
        if (!active) return;
        if (!responseText.trim()) {
          setIntake(null);
          return;
        }

        const data: IntakeRecord | null = JSON.parse(responseText);
        if (!data || !data.id) {
          setIntake(null);
          return;
        }

        setIntake(data);
        setFormData({
          mileage:
            data.mileage !== null && data.mileage !== undefined
              ? String(data.mileage)
              : "",
          fuelLevel:
            data.fuelLevel !== null && data.fuelLevel !== undefined
              ? String(data.fuelLevel)
              : "50",
          damages: data.damages || "",
          equipment: data.equipment || "",
        });
      } catch (error) {
        if (!active) return;
        console.error("Failed to fetch intake:", error);
        setIntake(null);
        toast.error("Nie udało się pobrać protokołu przyjęcia.");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void loadIntake();
    return () => {
      active = false;
    };
  }, [params.id, baseUrl]);

  const addPhotoFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_PHOTOS - stagedPhotos.length;
    if (remainingSlots <= 0) {
      toast.error(`Można dodać maksymalnie ${MAX_PHOTOS} zdjęć.`);
      return;
    }

    const accepted: StagedPhoto[] = [];
    for (const file of incoming) {
      if (accepted.length >= remainingSlots) {
        toast.warning(
          `Przekroczono limit ${MAX_PHOTOS} zdjęć — pominięto nadmiarowe pliki.`,
        );
        break;
      }
      if (file.type !== "image/jpeg" && file.type !== "image/png") {
        toast.error(
          `Plik "${file.name}" ma nieobsługiwany format. Dozwolone są zdjęcia JPG oraz PNG.`,
        );
        continue;
      }
      if (file.size > MAX_PHOTO_SIZE_BYTES) {
        toast.error(
          `Plik "${file.name}" przekracza maksymalny rozmiar 10 MB.`,
        );
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (accepted.length > 0) {
      setStagedPhotos((prev) => [...prev, ...accepted]);
    }
  };

  const removeStagedPhoto = (photoId: string) => {
    setStagedPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const handleSave = async () => {
    if (intake) return;

    setIsSaving(true);
    try {
      const fd = new FormData();
      fd.append("repairOrderId", String(params.id));
      if (formData.mileage.trim() !== "") {
        fd.append("mileage", formData.mileage.trim());
      }
      fd.append("fuelLevel", formData.fuelLevel);
      fd.append("damages", formData.damages);
      fd.append("equipment", formData.equipment);

      for (const item of stagedPhotos) {
        fd.append("photos", item.file);
      }

      const res = await fetch(`${baseUrl}/intakes`, {
        method: "POST",
        body: fd,
      });

      if (res.ok) {
        for (const item of stagedPhotos) {
          URL.revokeObjectURL(item.previewUrl);
        }
        setStagedPhotos([]);
        toast.success(
          "Protokół przyjęcia został zapisany i zablokowany do edycji.",
        );
        await fetchIntake();
      } else {
        const err = await res.json().catch(() => ({}));
        const message = Array.isArray(err.message)
          ? err.message.join(", ")
          : err.message || "Błąd zapisu protokołu.";
        toast.error(message);
      }
    } catch {
      toast.error("Błąd połączenia z serwerem.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!intake?.id) return;
    try {
      toast.info("Generowanie protokołu PDF...", { id: "download-intake" });
      await downloadAuthenticatedFile(
        `${baseUrl}/intakes/${intake.id}/pdf`,
        `Protokol_przyjecia_${String(params.id).substring(0, 8).toUpperCase()}.pdf`,
      );
      toast.success("Protokół PDF został pobrany.", { id: "download-intake" });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Nie udało się pobrać protokołu PDF.",
        { id: "download-intake" },
      );
    }
  };

  if (isLoading) {
    return (
      <div className="p-10 text-center animate-pulse text-zinc-500">
        Ładowanie protokołu...
      </div>
    );
  }

  const isLocked = Boolean(intake);
  const savedAttachments: IntakeAttachment[] = Array.isArray(
    intake?.attachments,
  )
    ? intake.attachments
    : [];
  const fuelNum = parseInt(formData.fuelLevel, 10) || 0;

  if (!isLocked && !canCreate) {
    return (
      <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
        <Link
          href={`/orders/${params.id}`}
          className="text-zinc-400 hover:text-white flex items-center gap-2 w-fit"
        >
          <ArrowLeft className="w-4 h-4" /> Wróć do zlecenia
        </Link>
        <GlassCard className="p-10 text-center text-zinc-400 flex flex-col items-center gap-3">
          <Lock className="w-10 h-10 text-zinc-600" />
          <h2 className="text-xl font-bold text-zinc-200">
            Brak sporządzonego protokołu przyjęcia
          </h2>
          <p className="text-sm text-zinc-500 max-w-md">
            Protokół przyjęcia pojazdu nie został jeszcze utworzony przez dział
            obsługi klienta lub administratora.
          </p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
      <Link
        href={`/orders/${params.id}`}
        className="text-zinc-400 hover:text-white flex items-center gap-2 w-fit"
      >
        <ArrowLeft className="w-4 h-4" /> Wróć do zlecenia
      </Link>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-blue-400">
              Protokół Przyjęcia Pojazdu
            </h1>
            {isLocked && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                <Lock className="w-3.5 h-3.5" /> Zatwierdzony (tylko do odczytu)
              </span>
            )}
          </div>
          <p className="text-zinc-400 mt-1">
            {isLocked
              ? "Dokument został trwale zapisany i nie podlega modyfikacji."
              : "Zanotuj stan pojazdu i dodaj zdjęcia w momencie przekazania go do serwisu."}
          </p>
        </div>

        {isLocked && (
          <div className="flex gap-2">
            <Button
              onClick={handleDownloadPdf}
              className="bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/30 rounded-full"
            >
              <Download className="w-4 h-4 mr-2" /> Pobierz PDF
            </Button>
          </div>
        )}
      </div>

      <GlassCard className="flex flex-col gap-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="grid gap-2">
            <Label className="text-zinc-300">Przebieg (km)</Label>
            <Input
              type="number"
              min={0}
              placeholder="np. 124500"
              value={formData.mileage}
              onChange={(e) =>
                setFormData({ ...formData, mileage: e.target.value })
              }
              className="bg-zinc-900 border-zinc-800 disabled:opacity-80"
              disabled={isLocked}
            />
          </div>
          <div className="grid gap-2">
            <Label className="text-zinc-300">Poziom Paliwa ({fuelNum}%)</Label>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={formData.fuelLevel}
              onChange={(e) =>
                setFormData({ ...formData, fuelLevel: e.target.value })
              }
              className="w-full accent-blue-500 mt-2 disabled:opacity-70"
              disabled={isLocked}
            />
            <div className="h-2.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  fuelNum <= 20
                    ? "bg-red-500"
                    : fuelNum <= 50
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                }`}
                style={{ width: `${fuelNum}%` }}
              />
            </div>
          </div>
          <div className="grid gap-2 md:col-span-2">
            <Label className="text-zinc-300">
              Uszkodzenia zewnętrzne (rysy, wgniecenia, odpryski)
            </Label>
            <textarea
              placeholder="Opisz widoczne uszkodzenia karoserii, szyb, felg lub brak uszkodzeń..."
              value={formData.damages}
              onChange={(e) =>
                setFormData({ ...formData, damages: e.target.value })
              }
              className="bg-zinc-900 border border-zinc-800 rounded-md p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[100px] disabled:opacity-80"
              disabled={isLocked}
            />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <Label className="text-zinc-300">
              Pozostawione wyposażenie (np. dowód rejestracyjny, kluczyki,
              fotelik)
            </Label>
            <textarea
              placeholder="Wymień przedmioty i dokumenty przekazane wraz z pojazdem..."
              value={formData.equipment}
              onChange={(e) =>
                setFormData({ ...formData, equipment: e.target.value })
              }
              className="bg-zinc-900 border border-zinc-800 rounded-md p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[80px] disabled:opacity-80"
              disabled={isLocked}
            />
          </div>
        </div>

        {/* Dokumentacja zdjęciowa */}
        <div className="border-t border-zinc-800/80 pt-6 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <Camera className="w-5 h-5 text-blue-400" />
                Dokumentacja zdjęciowa przyjęcia{" "}
                <span className="text-sm font-normal text-zinc-400">
                  (
                  {isLocked
                    ? savedAttachments.length
                    : `${stagedPhotos.length}/${MAX_PHOTOS}`}
                  )
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isLocked
                  ? "Zdjęcia dołączone w momencie przyjęcia pojazdu (uwzględnione również w wydruku PDF)."
                  : "Dodaj zdjęcia stanu pojazdu (JPG lub PNG, do 10 MB każde). Po zapisaniu protokołu zdjęć nie można już zmienić ani usunąć."}
              </p>
            </div>

            {!isLocked && (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) {
                      addPhotoFiles(e.target.files);
                    }
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={stagedPhotos.length >= MAX_PHOTOS || isSaving}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-blue-500/40 bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 rounded-full"
                >
                  <Camera className="w-4 h-4 mr-2" /> Dodaj zdjęcia
                </Button>
              </div>
            )}
          </div>

          {!isLocked ? (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files) {
                    addPhotoFiles(e.dataTransfer.files);
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? "border-blue-400 bg-blue-500/10"
                    : "border-zinc-800 bg-zinc-900/40 hover:border-zinc-700 hover:bg-zinc-900/70"
                }`}
              >
                <ImageIcon className="w-8 h-8 mx-auto mb-2 text-zinc-500" />
                <p className="text-sm text-zinc-300 font-medium">
                  Przeciągnij i upuść zdjęcia tutaj lub kliknij, aby wybrać z
                  urządzenia
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Formaty JPG, PNG • Maks. {MAX_PHOTOS} zdjęć • Do 10 MB na plik
                </p>
              </div>

              {stagedPhotos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {stagedPhotos.map((item) => (
                    <div
                      key={item.id}
                      className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        onClick={() =>
                          setLightbox({
                            url: item.previewUrl,
                            name: item.file.name,
                          })
                        }
                        className="w-full h-full object-cover cursor-zoom-in"
                      />
                      <button
                        type="button"
                        title="Usuń zdjęcie przed zapisem"
                        onClick={() => removeStagedPhoto(item.id)}
                        className="absolute top-2 right-2 h-7 w-7 rounded-full bg-black/75 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/50 to-transparent p-2 pointer-events-none">
                        <p className="text-[11px] text-zinc-100 truncate">
                          {item.file.name}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {formatBytes(item.file.size)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : savedAttachments.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {savedAttachments.map((att) => (
                <SavedPhotoTile
                  key={att.id}
                  attachment={att}
                  baseUrl={baseUrl}
                  onOpen={(url) =>
                    setLightbox({ url, name: att.originalFileName })
                  }
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800/70 bg-zinc-900/40 py-8 text-center text-zinc-500 text-sm">
              Brak zdjęć załączonych podczas przyjęcia pojazdu.
            </div>
          )}
        </div>

        {!isLocked ? (
          <div className="flex flex-col gap-4 pt-2">
            <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-amber-300">
                  Operacja nieodwracalna:
                </span>{" "}
                Po kliknięciu „Zapisz i zatwierdź protokół” dane oraz załączone
                zdjęcia zostaną trwale zablokowane i nie będzie możliwości ich
                późniejszej edycji ani usunięcia.
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                onClick={handleSave}
                disabled={isSaving}
                className="bg-blue-600 hover:bg-blue-500 text-white px-6"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Zapisywanie protokołu...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Zapisz i zatwierdź protokół
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : intake ? (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 text-emerald-400 bg-emerald-500/10 p-4 rounded-lg border border-emerald-500/20 text-sm text-center">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>
              Protokół zapisany{" "}
              {new Date(intake.createdAt).toLocaleString("pl-PL")}
              {intake.createdByUser?.fullName
                ? ` • Sporządził: ${intake.createdByUser.fullName}`
                : ""}{" "}
              • Edycja zablokowana
            </span>
          </div>
        ) : null}
      </GlassCard>

      {/* Lightbox podglądu zdjęcia */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full max-h-[92dvh] flex flex-col items-center gap-3"
          >
            <div className="w-full flex flex-wrap items-center justify-between gap-2 text-zinc-200 px-1">
              <span className="text-sm font-medium truncate min-w-0 flex-1">
                {lightbox.name}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightbox.url}
                  download={lightbox.name}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700"
                >
                  <Download className="w-3.5 h-3.5" /> Pobierz oryginał
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="h-8 w-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-100 flex items-center justify-center border border-zinc-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img
              src={lightbox.url}
              alt={lightbox.name}
              className="max-h-[75dvh] sm:max-h-[82dvh] max-w-full rounded-xl object-contain border border-zinc-800 shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SavedPhotoTile({
  attachment,
  baseUrl,
  onOpen,
}: {
  attachment: IntakeAttachment;
  baseUrl: string;
  onOpen: (url: string) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(
          `${baseUrl}/attachments/${attachment.id}/content`,
        );
        if (!res.ok) {
          if (!cancelled) setFailed(true);
          return;
        }
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setSrc(objectUrl);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [attachment.id, baseUrl]);

  return (
    <div
      onClick={() => src && onOpen(src)}
      className={`group relative aspect-[4/3] rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900/70 flex items-center justify-center ${
        src ? "cursor-zoom-in hover:border-blue-500/50" : ""
      } transition-colors`}
    >
      {src ? (
        <>
          <img
            src={src}
            alt={attachment.originalFileName}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-2.5">
            <div className="flex justify-end">
              <span className="h-7 w-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                <ZoomIn className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <p className="text-[11px] text-zinc-100 truncate">
                {attachment.originalFileName}
              </p>
              <p className="text-[10px] text-zinc-300">
                {formatBytes(attachment.size)}
              </p>
            </div>
          </div>
        </>
      ) : failed ? (
        <span className="text-xs text-red-400 px-2 text-center">
          Nie udało się wczytać zdjęcia
        </span>
      ) : (
        <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
      )}
    </div>
  );
}
