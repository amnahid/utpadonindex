"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Save,
  Send,
  CheckCircle2,
  Building2,
  Globe2,
  Wrench,
  Camera,
  Users,
  ShieldAlert,
  RotateCcw,
  Sparkles,
  MessageCircle,
  AlertCircle,
  Edit3,
  PlusCircle,
  Wallet,
  ExternalLink,
} from "lucide-react";
import { Stepper, type StepMeta } from "./Stepper";
import { GPSLock, type DuplicateMatch, type GpsFix } from "./GPSLock";
import { CameraCapture } from "./CameraCapture";
import { VisitReadinessPanel, type ReadinessItem } from "./VisitReadinessPanel";
import { Button } from "@/components/ui/Button";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { getFieldDB, type DraftPhoto } from "@/lib/pwa/db";
import {
  EXPORT_MARKETS,
  TAXONOMY_CATEGORY_LABELS,
  type AgentRevisionFactory,
  type GroupedTaxonomies,
  type OcrCardSuggestion,
  type PlatformSettings,
  type TaxonomyCategory,
  type TaxonomyOption,
} from "@/types/domain";
import { MAX_GPS_ACCURACY_M } from "@/lib/billing/credits";

const AUTOSAVE_KEY = "uix_active_intake_draft_v1";

const WORKFORCE_OPTIONS = [
  "50 - 150",
  "150 - 250",
  "250 - 500",
  "500 - 1,000",
  "1,000 - 2,000",
  "2,000+",
] as const;

const EXPORT_STATUS_OPTIONS = [
  "Direct Exporter (80%+)",
  "Mixed Export & Domestic",
  "Deemed Exporter (RMG Supply)",
  "Domestic Only",
] as const;

const MACHINERY_BRANDS = [
  "Juki",
  "Brother",
  "Fukuhara",
  "Toyota Air-Jet",
  "Picanol",
  "Haitian",
  "Santoni",
  "Tonello Ozone",
  "BHS Corrugator",
  "Haas CNC",
  "Sacmi Kiln",
  "Sclavos Dyeing",
] as const;

const POWER_PRESETS = [
  "1.8 MW gas captive + 45,000 sq ft roof",
  "1.2 MW REB + 30,000 sq ft steel shed",
  "850 kW substation + 22,000 sq ft tin roof",
  "EPZ dedicated feeder + 35,000 sq ft flat roof",
] as const;

interface SubmittedReceipt {
  factory_code: string;
  registered_name: string;
  status: string;
  cluster: string;
  gpsSummary: string;
  photoCount: number;
  waOptIn: "Yes" | "No";
}

interface PersistedDraft {
  registeredName: string;
  entityClass: string;
  sector: string;
  cluster: string;
  address: string;
  workforce: string;
  website: string;
  gps: GpsFix | null;
  coreProducts: string;
  exportStatus: string;
  exportMarkets: string[];
  moq: string;
  capacity: string;
  certs: string[];
  machinery: string;
  rawMaterials: string;
  vendorNeeds: string[];
  powerProfile: string;
  commName: string;
  commRole: string;
  commPhone: string;
  commEmail: string;
  procName: string;
  procRole: string;
  procPhone: string;
  procEmail: string;
  waOptIn: "Yes" | "No";
  savedAt: string;
}

export function IntakeWizard({
  agentCode,
  initialTaxonomies,
  settings,
  draftId,
  initialRevisionFactory,
  revisionMode = "fix",
}: {
  agentCode: string;
  initialTaxonomies: GroupedTaxonomies;
  settings?: PlatformSettings;
  draftId?: number;
  initialRevisionFactory?: AgentRevisionFactory | null;
  revisionMode?: "fix" | "refresh";
}) {
  const maxGpsAccuracyM = settings?.max_gps_accuracy_m ?? MAX_GPS_ACCURACY_M;
  const duplicateRadiusM = settings?.duplicate_radius_m ?? 50;
  const agentPayoutBdt = settings?.agent_payout_bdt ?? 250;

  const router = useRouter();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const [activeDraftId, setActiveDraftId] = React.useState<number | undefined>(draftId);
  const [ocrSuggestion, setOcrSuggestion] = React.useState<OcrCardSuggestion | null>(null);
  const isRevising = Boolean(initialRevisionFactory);

  const [taxonomies, setTaxonomies] = React.useState<GroupedTaxonomies>(initialTaxonomies);
  const [proposeCategory, setProposeCategory] = React.useState<TaxonomyCategory | null>(null);
  const [proposeLabel, setProposeLabel] = React.useState("");
  const [proposeDesc, setProposeDesc] = React.useState("");
  const [proposeBrokerRisk, setProposeBrokerRisk] = React.useState(false);
  const [proposing, setProposing] = React.useState(false);
  const [proposeError, setProposeError] = React.useState<string | null>(null);

  const [step, setStep] = React.useState(1);
  const [submitting, setSubmitting] = React.useState(false);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [receipt, setReceipt] = React.useState<SubmittedReceipt | null>(null);
  const [restoredFromStorage, setRestoredFromStorage] = React.useState(false);
  const [lastSavedLabel, setLastSavedLabel] = React.useState<string | null>(null);
  const [statusMessage, setStatusMessage] = React.useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [duplicates, setDuplicates] = React.useState<DuplicateMatch[]>([]);

  // Form state
  const rev = initialRevisionFactory ?? null;
  const [registeredName, setRegisteredName] = React.useState(rev?.registered_name ?? "");
  const [entityClass, setEntityClass] = React.useState<string>(
    rev?.entity_classification ??
      initialTaxonomies.entity_classifications[0]?.label ??
      "Direct Manufacturer (Own Factory)"
  );
  const [sector, setSector] = React.useState<string>(
    rev?.primary_sector ?? initialTaxonomies.sectors[0]?.label ?? "Knitwear & RMG"
  );
  const [cluster, setCluster] = React.useState<string>(
    rev?.industrial_cluster ??
      initialTaxonomies.industrial_clusters[0]?.label ??
      "Gazipur (Konabari / Sreepur)"
  );
  const [address, setAddress] = React.useState(rev?.physical_address ?? "");
  const [workforce, setWorkforce] = React.useState<string>(rev?.workforce_size ?? "250 - 500");
  const [website, setWebsite] = React.useState(rev?.website_or_fb ?? "");
  const [gps, setGps] = React.useState<GpsFix | null>(
    rev && rev.gps_lat !== null && rev.gps_lng !== null && rev.gps_accuracy_m !== null
      ? { lat: rev.gps_lat, lng: rev.gps_lng, accuracyM: rev.gps_accuracy_m }
      : null
  );

  const [coreProducts, setCoreProducts] = React.useState(rev?.core_products ?? "");
  const [exportStatus, setExportStatus] = React.useState<string>(
    rev?.export_status ?? EXPORT_STATUS_OPTIONS[0]
  );
  const [exportMarkets, setExportMarkets] = React.useState<string[]>(
    rev?.export_markets?.length ? rev.export_markets : ["EU (Germany / Netherlands / France)"]
  );
  const [moq, setMoq] = React.useState(rev?.moq_lead_time ?? "1,000 pcs • 45 days");
  const [capacity, setCapacity] = React.useState(rev?.monthly_capacity ?? "150,000 pcs/month");
  const [certs, setCerts] = React.useState<string[]>(
    rev ? rev.certifications : ["OEKO-TEX Standard 100"]
  );

  const [machinery, setMachinery] = React.useState(rev?.machinery_observed ?? "");
  const [rawMaterials, setRawMaterials] = React.useState(rev?.raw_materials ?? "");
  const [vendorNeeds, setVendorNeeds] = React.useState<string[]>(
    rev ? rev.vendor_needs : ["Rooftop Solar EPC"]
  );
  const [powerProfile, setPowerProfile] = React.useState<string>(
    rev?.power_roof_profile || POWER_PRESETS[1]
  );

  const [photos, setPhotos] = React.useState<Array<DraftPhoto & { previewUrl?: string }>>([]);

  const [commName, setCommName] = React.useState(rev?.commercial_contact.name ?? "");
  const [commRole, setCommRole] = React.useState(
    rev?.commercial_contact.designation || "Head of Merchandising"
  );
  const [commPhone, setCommPhone] = React.useState(rev?.commercial_contact.phone || "+8801");
  const [commEmail, setCommEmail] = React.useState(rev?.commercial_contact.email ?? "");
  const [procName, setProcName] = React.useState(rev?.procurement_contact.name ?? "");
  const [procRole, setProcRole] = React.useState(
    rev?.procurement_contact.designation || "Procurement Manager"
  );
  const [procPhone, setProcPhone] = React.useState(rev?.procurement_contact.phone || "+8801");
  const [procEmail, setProcEmail] = React.useState(rev?.procurement_contact.email ?? "");
  const [waOptIn, setWaOptIn] = React.useState<"Yes" | "No">(rev?.whatsapp_opt_in ?? "Yes");

  const hydratedRef = React.useRef(false);

  // Cache approved taxonomies in IndexedDB for offline fallback
  React.useEffect(() => {
    void getFieldDB()
      .cachedTaxonomies.put({
        id: "default",
        data: initialTaxonomies,
        cached_at: new Date().toISOString(),
      })
      .catch(() => {});
  }, [initialTaxonomies]);

  // Restore saved draft from Dexie (draftId) OR localStorage once on mount
  React.useEffect(() => {
    if (initialRevisionFactory) {
      hydratedRef.current = true;
      return;
    }

    if (draftId) {
      void getFieldDB()
        .draftVisits.get(draftId)
        .then(async (saved) => {
          if (!saved) return;
          setRegisteredName(saved.registered_name === "Untitled Factory" ? "" : saved.registered_name);
          setEntityClass(saved.entity_classification);
          setSector(saved.primary_sector);
          setCluster(saved.industrial_cluster);
          setAddress(saved.physical_address);
          setWorkforce(saved.workforce_size);
          setWebsite(saved.website_or_fb);
          if (saved.gps_lat !== null && saved.gps_lng !== null && saved.gps_accuracy_m !== null) {
            setGps({ lat: saved.gps_lat, lng: saved.gps_lng, accuracyM: saved.gps_accuracy_m });
          }
          setCoreProducts(saved.core_products);
          setExportStatus(saved.export_status);
          setExportMarkets(saved.export_markets);
          setMoq(saved.moq_lead_time);
          setCapacity(saved.monthly_capacity);
          setCerts(saved.certifications);
          setMachinery(saved.machinery_observed);
          setRawMaterials(saved.raw_materials);
          setVendorNeeds(saved.vendor_needs);
          setPowerProfile(saved.power_roof_profile);
          setCommName(saved.commercial_contact_name);
          setCommRole(saved.commercial_contact_designation);
          setCommPhone(saved.commercial_contact_phone || "+8801");
          setCommEmail(saved.commercial_contact_email);
          setProcName(saved.procurement_contact_name);
          setProcRole(saved.procurement_contact_designation);
          setProcPhone(saved.procurement_contact_phone || "+8801");
          setProcEmail(saved.procurement_contact_email);
          setWaOptIn(saved.whatsapp_opt_in);
          const restoredPhotos = await Promise.all(
            saved.photos.map(async (p) => {
              const previewUrl = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => resolve("");
                reader.readAsDataURL(p.blob);
              });
              return { ...p, previewUrl: previewUrl || undefined };
            })
          );
          setPhotos(restoredPhotos);
          setActiveDraftId(saved.id);
          setRestoredFromStorage(true);
          setStatusMessage({
            type: "ok",
            text: `Loaded offline draft "${saved.registered_name}" with ${saved.photos.length} watermarked photo(s).`,
          });
        })
        .catch(() => {})
        .finally(() => {
          hydratedRef.current = true;
        });
      return;
    }

    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<PersistedDraft>;
        if (d.registeredName || d.address || d.coreProducts || d.gps) {
          setRegisteredName(d.registeredName ?? "");
          setEntityClass(d.entityClass ?? initialTaxonomies.entity_classifications[0]?.label ?? "Direct Manufacturer (Own Factory)");
          setSector(d.sector ?? initialTaxonomies.sectors[0]?.label ?? "Knitwear & RMG");
          setCluster(d.cluster ?? initialTaxonomies.industrial_clusters[0]?.label ?? "Gazipur (Konabari / Sreepur)");
          setAddress(d.address ?? "");
          setWorkforce(d.workforce ?? "250 - 500");
          setWebsite(d.website ?? "");
          setGps(d.gps ?? null);
          setCoreProducts(d.coreProducts ?? "");
          setExportStatus(d.exportStatus ?? EXPORT_STATUS_OPTIONS[0]);
          setExportMarkets(d.exportMarkets ?? ["EU (Germany / Netherlands / France)"]);
          setMoq(d.moq ?? "1,000 pcs • 45 days");
          setCapacity(d.capacity ?? "150,000 pcs/month");
          setCerts(d.certs ?? []);
          setMachinery(d.machinery ?? "");
          setRawMaterials(d.rawMaterials ?? "");
          setVendorNeeds(d.vendorNeeds ?? []);
          setPowerProfile(d.powerProfile ?? POWER_PRESETS[1]);
          setCommName(d.commName ?? "");
          setCommRole(d.commRole ?? "Head of Merchandising");
          setCommPhone(d.commPhone ?? "+8801");
          setCommEmail(d.commEmail ?? "");
          setProcName(d.procName ?? "");
          setProcRole(d.procRole ?? "Procurement Manager");
          setProcPhone(d.procPhone ?? "+8801");
          setProcEmail(d.procEmail ?? "");
          setWaOptIn(d.waOptIn ?? "Yes");
          setRestoredFromStorage(true);
          if (d.savedAt) {
            setLastSavedLabel(
              new Intl.DateTimeFormat("en-GB", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
              }).format(new Date(d.savedAt))
            );
          }
        }
      }
    } catch {
      // Ignore corrupt draft
    } finally {
      hydratedRef.current = true;
    }
  }, []);

  // Auto-save form text fields to localStorage
  React.useEffect(() => {
    if (!hydratedRef.current || receipt) return;
    if (!registeredName && !address && !coreProducts && !gps && !machinery && !commName && !procName) {
      return;
    }
    const timer = setTimeout(() => {
      try {
        const now = new Date().toISOString();
        const payload: PersistedDraft = {
          registeredName,
          entityClass,
          sector,
          cluster,
          address,
          workforce,
          website,
          gps,
          coreProducts,
          exportStatus,
          exportMarkets,
          moq,
          capacity,
          certs,
          machinery,
          rawMaterials,
          vendorNeeds,
          powerProfile,
          commName,
          commRole,
          commPhone,
          commEmail,
          procName,
          procRole,
          procPhone,
          procEmail,
          waOptIn,
          savedAt: now,
        };
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(payload));
        setLastSavedLabel(
          new Intl.DateTimeFormat("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          }).format(new Date(now))
        );
      } catch {
        // Storage quota full
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    registeredName,
    entityClass,
    sector,
    cluster,
    address,
    workforce,
    website,
    gps,
    coreProducts,
    exportStatus,
    exportMarkets,
    moq,
    capacity,
    certs,
    machinery,
    rawMaterials,
    vendorNeeds,
    powerProfile,
    commName,
    commRole,
    commPhone,
    commEmail,
    procName,
    procRole,
    procPhone,
    procEmail,
    waOptIn,
    receipt,
  ]);

  function toggleArray(list: string[], value: string, setter: (v: string[]) => void) {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  function appendMachineryBrand(brand: string) {
    if (machinery.toLowerCase().includes(brand.toLowerCase())) return;
    setMachinery((prev) => (prev.trim() ? `${prev.trim()}, ${brand}` : brand));
  }

  function clearFieldError(key: string) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }

  function openPropose(cat: TaxonomyCategory) {
    setProposeCategory(cat);
    setProposeLabel("");
    setProposeDesc("");
    setProposeBrokerRisk(false);
    setProposeError(null);
  }

  async function handleSubmitProposal(e: React.FormEvent) {
    e.preventDefault();
    if (!proposeCategory || proposeLabel.trim().length < 2) {
      setProposeError("Enter a clear name (min. 2 characters).");
      return;
    }
    setProposing(true);
    setProposeError(null);
    try {
      const res = await fetch("/api/taxonomies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: proposeCategory,
          label: proposeLabel.trim(),
          description: proposeDesc.trim(),
          is_broker_risk: proposeCategory === "entity_classification" ? proposeBrokerRisk : false,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        option?: TaxonomyOption;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.option) {
        setProposeError(json.message || "Could not submit proposal.");
        setProposing(false);
        return;
      }

      const opt = json.option;
      setTaxonomies((prev) => {
        const keyMap: Record<TaxonomyCategory, keyof GroupedTaxonomies> = {
          entity_classification: "entity_classifications",
          sector: "sectors",
          industrial_cluster: "industrial_clusters",
          certification: "certifications",
          vendor_need: "vendor_needs",
        };
        const k = keyMap[opt.category];
        return { ...prev, [k]: [opt, ...prev[k]] };
      });

      if (opt.category === "entity_classification") setEntityClass(opt.label);
      if (opt.category === "sector") setSector(opt.label);
      if (opt.category === "industrial_cluster") setCluster(opt.label);
      if (opt.category === "certification") {
        setCerts((prev) => (prev.includes(opt.label) ? prev : [...prev, opt.label]));
      }
      if (opt.category === "vendor_need") {
        setVendorNeeds((prev) => (prev.includes(opt.label) ? prev : [...prev, opt.label]));
      }

      setStatusMessage({
        type: "ok",
        text:
          opt.status === "pending"
            ? `Proposed "${opt.label}" for Admin approval! Selected for this visit — hidden from Buyer/Vendor portals until approved.`
            : `Created and published "${opt.label}".`,
      });
      setProposeCategory(null);
    } catch {
      setProposeError("Network error submitting proposal.");
    } finally {
      setProposing(false);
    }
  }

  function resetForm() {
    setRegisteredName("");
    setEntityClass(taxonomies.entity_classifications[0]?.label ?? "Direct Manufacturer (Own Factory)");
    setSector(taxonomies.sectors[0]?.label ?? "Knitwear & RMG");
    setCluster(taxonomies.industrial_clusters[0]?.label ?? "Gazipur (Konabari / Sreepur)");
    setAddress("");
    setWorkforce("250 - 500");
    setWebsite("");
    setGps(null);
    setDuplicates([]);
    setCoreProducts("");
    setExportStatus(EXPORT_STATUS_OPTIONS[0]);
    setExportMarkets(["EU (Germany / Netherlands / France)"]);
    setMoq("1,000 pcs • 45 days");
    setCapacity("150,000 pcs/month");
    setCerts(["OEKO-TEX Standard 100"]);
    setMachinery("");
    setRawMaterials("");
    setVendorNeeds(["Rooftop Solar EPC"]);
    setPowerProfile(POWER_PRESETS[1]);
    setPhotos([]);
    setCommName("");
    setCommRole("Head of Merchandising");
    setCommPhone("+8801");
    setCommEmail("");
    setProcName("");
    setProcRole("Procurement Manager");
    setProcPhone("+8801");
    setProcEmail("");
    setWaOptIn("Yes");
    setFieldErrors({});
    setStatusMessage(null);
    setRestoredFromStorage(false);
    setLastSavedLabel(null);
    setReceipt(null);
    setStep(1);
    try {
      localStorage.removeItem(AUTOSAVE_KEY);
    } catch {}
  }

  function fillSampleVisit() {
    setRegisteredName("Savar Green Knit Composite Ltd.");
    setEntityClass(
      taxonomies.entity_classifications[1]?.label ??
        taxonomies.entity_classifications[0]?.label ??
        "Export-Oriented Vertical Mill"
    );
    setSector("Knitwear & RMG");
    setCluster("Savar / Ashulia");
    setAddress("Plot 18, Zirabo Industrial Belt, Ashulia, Savar, Dhaka 1341");
    setWorkforce("500 - 1,000");
    setWebsite("https://savargreenknit-demo.com.bd");
    setGps({ lat: 23.9142, lng: 90.2891, accuracyM: 12, capturedAt: new Date().toISOString() });
    setDuplicates([]);
    setCoreProducts("360 GSM organic cotton fleece hoodies, ring-spun jersey crew necks, brushed joggers");
    setExportStatus("Direct Exporter (80%+)");
    setExportMarkets(["EU (Germany / Netherlands / France)", "UK"]);
    setMoq("1,200 pcs/style • 45 days");
    setCapacity("280,000 pcs/month");
    setCerts(["GOTS Organic", "OEKO-TEX Standard 100", "BSCI / amfori"]);
    setMachinery("28 Fukuhara circular knitters, 190 Juki sewing lines, 4 Sclavos dyeing vessels");
    setRawMaterials("30/1 GOTS cotton yarn, recycled poly fleece, YKK zippers, reactive dyes");
    setVendorNeeds(["Rooftop Solar EPC", "Dyes & Specialty Chemicals", "ERP / Production Software"]);
    setPowerProfile("1.8 MW gas captive + 45,000 sq ft roof");
    setCommName("Farhan Mahmud");
    setCommRole("Head of Merchandising");
    setCommPhone("+8801712889901");
    setCommEmail("exports@savargreenknit-demo.com.bd");
    setProcName("Sajib Chowdhury");
    setProcRole("AGM Procurement");
    setProcPhone("+8801712889902");
    setProcEmail("procurement@savargreenknit-demo.com.bd");
    setWaOptIn("Yes");
    setFieldErrors({});
    setStatusMessage({
      type: "ok",
      text: "Sample visit loaded! Capture photos in Step 4 (or use the QA sample button) and submit.",
    });
  }

  // Real-time Anti-Broker Pre-Check
  const brokerWarnings = React.useMemo(() => {
    const warnings: string[] = [];
    const nameLower = registeredName.toLowerCase();
    if (/(trading|buying house|overseas|sourcing|associates|international)/.test(nameLower)) {
      warnings.push("Name includes trading/buying-house terms. Gemini will score higher broker risk.");
    }
    if (entityClass.toLowerCase().includes("trading") || entityClass.toLowerCase().includes("broker")) {
      warnings.push("Entity classified as Trading/Buying House — Admin may flag & exclude.");
    }
    if (step >= 3 && !machinery.trim()) {
      warnings.push("No physical machinery logged — major indicator of non-manufacturing office.");
    }
    const cleanComm = commPhone.replace(/\D/g, "");
    const cleanProc = procPhone.replace(/\D/g, "");
    if (cleanComm.length >= 10 && cleanComm === cleanProc) {
      warnings.push("Commercial & Procurement contacts share the same phone number.");
    }
    return warnings;
  }, [registeredName, entityClass, machinery, commPhone, procPhone, step]);

  // Step completion & readiness checklist
  const gpsValid = Boolean(gps && gps.accuracyM <= maxGpsAccuracyM && duplicates.length === 0);
  const step1Complete = gpsValid && registeredName.trim().length >= 2 && address.trim().length >= 4;
  const step2Complete = coreProducts.trim().length >= 4 && moq.trim().length >= 2;
  const step3Complete = machinery.trim().length >= 4;
  const requiredPhotoCount = (["gate_photo", "floor_photo", "visiting_card"] as const).filter((t) =>
    photos.some((p) => p.evidence_type === t)
  ).length;
  const step4Complete = requiredPhotoCount === 3;
  const step5Complete =
    commName.trim().length >= 2 &&
    commPhone.trim().length >= 10 &&
    procName.trim().length >= 2 &&
    procPhone.trim().length >= 10;

  const readinessItems: ReadinessItem[] = [
    {
      id: "gps",
      label: "GPS Gate Lock",
      detail: !gps
        ? "Not captured yet"
        : duplicates.length > 0
        ? `Duplicate ${duplicates[0].distance_m}m away`
        : gps.accuracyM > maxGpsAccuracyM
        ? `Weak signal (±${gps.accuracyM}m)`
        : `Locked ±${gps.accuracyM}m • Clear`,
      done: gpsValid,
      warn: Boolean(gps && !gpsValid),
      step: 1,
    },
    {
      id: "identity",
      label: "Factory Identity",
      detail: registeredName.trim() ? registeredName.trim() : "Name & gate address required",
      done: registeredName.trim().length >= 2 && address.trim().length >= 4,
      step: 1,
    },
    {
      id: "sourcing",
      label: "Sourcing Intel",
      detail: step2Complete ? `${certs.length} cert(s) • ${exportMarkets.length} market(s)` : "Core products required",
      done: step2Complete,
      step: 2,
    },
    {
      id: "signals",
      label: "Floor Machinery",
      detail: step3Complete ? `${vendorNeeds.length} vendor need(s) tagged` : "Log observed machines",
      done: step3Complete,
      step: 3,
    },
    {
      id: "photos",
      label: "Watermarked Photos",
      detail: `${requiredPhotoCount}/3 required captured`,
      done: step4Complete,
      step: 4,
    },
    {
      id: "contacts",
      label: "Separated Contacts",
      detail: step5Complete
        ? "Export & Procurement ready"
        : "Both buyer & vendor contacts",
      done: step5Complete,
      step: 5,
    },
  ];

  const readinessScore = Math.round(
    (readinessItems.filter((i) => i.done).length / readinessItems.length) * 100
  );

  const stepsMeta: StepMeta[] = [
    {
      num: 1,
      label: "Identity & GPS Gate Lock",
      shortLabel: "Identity",
      complete: step1Complete,
      hasError: Boolean(fieldErrors.gps || fieldErrors.registeredName || fieldErrors.address),
    },
    {
      num: 2,
      label: "Buyer-Side Sourcing Intel",
      shortLabel: "Sourcing",
      complete: step2Complete,
      hasError: Boolean(fieldErrors.coreProducts),
    },
    {
      num: 3,
      label: "Vendor Buying Signals",
      shortLabel: "Signals",
      complete: step3Complete,
    },
    {
      num: 4,
      label: "Watermarked Evidence Studio",
      shortLabel: "Photos",
      complete: step4Complete,
    },
    {
      num: 5,
      label: "Contacts, Opt-In & Review",
      shortLabel: "Review",
      complete: step5Complete,
      hasError: Boolean(
        fieldErrors.commName || fieldErrors.commPhone || fieldErrors.procName || fieldErrors.procPhone
      ),
    },
  ];

  function validateStep(targetStep: number): Record<string, string> {
    const errs: Record<string, string> = {};
    if (targetStep === 1) {
      if (!gps) errs.gps = "Capture a GPS lock near the main gate before continuing.";
      else if (gps.accuracyM > maxGpsAccuracyM)
        errs.gps = `GPS accuracy (±${gps.accuracyM}m) exceeds ±${maxGpsAccuracyM}m limit.`;
      else if (duplicates.length > 0)
        errs.gps = `Duplicate factory ${duplicates[0].factory_code} detected ${duplicates[0].distance_m}m away.`;
      if (registeredName.trim().length < 2)
        errs.registeredName = "Enter the registered factory name from the signboard.";
      if (address.trim().length < 4)
        errs.address = "Enter the physical gate address (plot, road, area).";
    }
    if (targetStep === 2) {
      if (coreProducts.trim().length < 4)
        errs.coreProducts = "Describe the main products manufactured on-site.";
    }
    if (targetStep === 5) {
      if (commName.trim().length < 2) errs.commName = "Commercial contact name is required.";
      if (commPhone.trim().length < 10) errs.commPhone = "Enter a valid phone (+8801XXXXXXXXX).";
      if (procName.trim().length < 2) errs.procName = "Procurement contact name is required.";
      if (procPhone.trim().length < 10) errs.procPhone = "Enter a valid phone (+8801XXXXXXXXX).";
    }
    return errs;
  }

  function moveToStep(next: number) {
    setStatusMessage(null);
    setStep(next);
    setTimeout(() => {
      headingRef.current?.focus();
    }, 20);
  }

  function handleNext() {
    const errs = validateStep(step);
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatusMessage({
        type: "error",
        text: Object.values(errs)[0],
      });
      return;
    }
    setFieldErrors({});
    moveToStep(Math.min(5, step + 1));
  }

  async function saveToIndexedDB(status: "draft" | "queued") {
    const db = getFieldDB();
    const now = new Date().toISOString();
    const cleanPhotos: DraftPhoto[] = photos.map(({ previewUrl: _omit, ...rest }) => rest);
    const payload = {
      status,
      updatedAt: now,
      reviseFactoryId: initialRevisionFactory?.id,
      reviseFactoryCode: initialRevisionFactory?.factory_code,
      registered_name: registeredName || "Untitled Factory",
      entity_classification: entityClass,
      primary_sector: sector,
      industrial_cluster: cluster,
      physical_address: address,
      workforce_size: workforce,
      website_or_fb: website,
      gps_lat: gps?.lat ?? null,
      gps_lng: gps?.lng ?? null,
      gps_accuracy_m: gps?.accuracyM ?? null,
      core_products: coreProducts,
      export_status: exportStatus,
      export_markets: exportMarkets,
      moq_lead_time: moq,
      monthly_capacity: capacity,
      certifications: certs,
      machinery_observed: machinery,
      raw_materials: rawMaterials,
      vendor_needs: vendorNeeds,
      power_roof_profile: powerProfile,
      photos: cleanPhotos,
      commercial_contact_name: commName,
      commercial_contact_designation: commRole,
      commercial_contact_phone: commPhone,
      commercial_contact_email: commEmail,
      procurement_contact_name: procName,
      procurement_contact_designation: procRole,
      procurement_contact_phone: procPhone,
      procurement_contact_email: procEmail,
      whatsapp_opt_in: waOptIn,
    };

    if (activeDraftId) {
      await db.draftVisits.update(activeDraftId, payload);
      return activeDraftId;
    }

    const newId = await db.draftVisits.add({
      localId: `local-${Date.now()}`,
      factoryCodeDraft: `DRAFT-${String(Date.now()).slice(-4)}`,
      createdAt: now,
      ...payload,
    });
    setActiveDraftId(newId);
    return newId;
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    setStatusMessage(null);
    try {
      await saveToIndexedDB("draft");
      setStatusMessage({
        type: "ok",
        text: "Draft & watermarked photos saved offline to IndexedDB Queue.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Could not save offline draft.",
      });
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSubmit() {
    setStatusMessage(null);
    const allErrors = {
      ...validateStep(1),
      ...validateStep(2),
      ...validateStep(5),
    };
    if (Object.keys(allErrors).length > 0) {
      setFieldErrors(allErrors);
      const firstErrStep = allErrors.gps || allErrors.registeredName || allErrors.address
        ? 1
        : allErrors.coreProducts
        ? 2
        : 5;
      setStatusMessage({ type: "error", text: Object.values(allErrors)[0] });
      moveToStep(firstErrStep);
      return;
    }

    if (!gps) return;

    if (!navigator.onLine) {
      await saveToIndexedDB("queued");
      setStatusMessage({
        type: "ok",
        text: "Offline — visit queued securely in IndexedDB for sync once back online.",
      });
      router.push("/agent/queue");
      return;
    }

    setSubmitting(true);
    try {
      const evidencePaths: Array<{ evidence_type: DraftPhoto["evidence_type"]; storage_path: string }> = [];
      const draftCode = `UIX-${String(Date.now()).slice(-5)}`;

      for (const p of photos) {
        const urlRes = await fetch("/api/agent/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ factoryCode: draftCode, fileType: p.evidence_type }),
        });
        const urlJson = (await urlRes.json()) as {
          ok?: boolean;
          storagePath?: string;
          signedUrl?: string | null;
          mode?: string;
        };
        if (urlJson.ok && urlJson.storagePath) {
          if (urlJson.mode === "supabase_signed_url" && urlJson.signedUrl) {
            await fetch(urlJson.signedUrl, {
              method: "PUT",
              headers: { "Content-Type": "image/jpeg" },
              body: p.blob,
            });
          }
          evidencePaths.push({
            evidence_type: p.evidence_type,
            storage_path: urlJson.storagePath,
          });
        }
      }

      const submitEndpoint = initialRevisionFactory
        ? `/api/agent/submissions/${initialRevisionFactory.id}`
        : "/api/agent/submit";
      const submitMethod = initialRevisionFactory ? "PATCH" : "POST";

      const submitRes = await fetch(submitEndpoint, {
        method: submitMethod,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registered_name: registeredName.trim(),
          entity_classification: entityClass,
          primary_sector: sector,
          industrial_cluster: cluster,
          physical_address: address.trim(),
          workforce_size: workforce,
          website_or_fb: website.trim(),
          gps_lat: gps.lat,
          gps_lng: gps.lng,
          gps_accuracy_m: gps.accuracyM,
          core_products: coreProducts.trim(),
          export_status: exportStatus,
          export_markets: exportMarkets,
          moq_lead_time: moq,
          monthly_capacity: capacity,
          certifications: certs,
          machinery_observed: machinery,
          raw_materials: rawMaterials,
          vendor_needs: vendorNeeds,
          power_roof_profile: powerProfile,
          whatsapp_opt_in: waOptIn,
          commercial_contact: {
            name: commName.trim(),
            designation: commRole.trim(),
            phone: commPhone.trim(),
            email: commEmail.trim(),
          },
          procurement_contact: {
            name: procName.trim(),
            designation: procRole.trim(),
            phone: procPhone.trim(),
            email: procEmail.trim(),
          },
          evidence_paths: evidencePaths,
        }),
      });

      const submitJson = (await submitRes.json()) as {
        ok?: boolean;
        message?: string;
        factory?: { factory_code: string; registered_name: string; status: string };
      };

      if (!submitRes.ok || !submitJson.ok || !submitJson.factory) {
        setStatusMessage({ type: "error", text: submitJson.message || "Submission failed." });
        return;
      }

      try {
        localStorage.removeItem(AUTOSAVE_KEY);
        if (activeDraftId) {
          await getFieldDB().draftVisits.update(activeDraftId, {
            status: "synced",
            syncedFactoryCode: submitJson.factory.factory_code,
            errorMessage: undefined,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch {}

      setReceipt({
        factory_code: submitJson.factory.factory_code,
        registered_name: submitJson.factory.registered_name,
        status: submitJson.factory.status,
        cluster,
        gpsSummary: `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} (±${gps.accuracyM}m)`,
        photoCount: photos.length,
        waOptIn,
      });
    } catch {
      await saveToIndexedDB("queued");
      setStatusMessage({
        type: "ok",
        text: "Network interrupted — saved securely to offline IndexedDB Queue for retry.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  // SUBMISSION RECEIPT VIEW
  if (receipt) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <div className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-sm">
          <div className="bg-[#061a14] px-6 py-8 text-center text-white">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </span>
            <p className="mt-4 font-mono text-xs font-bold uppercase tracking-widest text-emerald-300">
              {isRevising ? "Revision Resubmitted for Audit" : "Ground-Truth Submission Recorded"}
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight">
              {receipt.factory_code}
            </h1>
            <p className="mt-1 text-sm text-emerald-100/90">{receipt.registered_name}</p>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#e6ede9] bg-[#f8fbfa] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Status</div>
                <div className="mt-1 font-bold text-amber-800">Pending Admin OCR Audit</div>
              </div>
              <div className="rounded-xl border border-[#e6ede9] bg-[#f8fbfa] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Estimated Payout</div>
                <div className="mt-1 font-bold text-emerald-800">৳{agentPayoutBdt} upon approval</div>
              </div>
              <div className="rounded-xl border border-[#e6ede9] bg-[#f8fbfa] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">GPS Lock</div>
                <div className="mt-1 font-mono font-semibold text-slate-900">{receipt.gpsSummary}</div>
              </div>
              <div className="rounded-xl border border-[#e6ede9] bg-[#f8fbfa] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Evidence & Opt-In</div>
                <div className="mt-1 font-semibold text-slate-900">
                  {receipt.photoCount} photo(s) • WA: {receipt.waOptIn}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <strong>AI Enrichment Running:</strong> Gemini 2.5 Flash OCR, broker-risk scoring, and 768-dim embedding indexing were dispatched in the background via Next.js <code className="font-mono">after()</code>.
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button onClick={resetForm} className="flex-1">
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Start Next Visit
              </Button>
              <Link
                href="/agent/earnings"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Wallet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                View Earnings
              </Link>
              <Link
                href="/admin/audits"
                prefetch={false}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Admin Audit
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Page Title & Utility Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950">
              Factory Verification Intake
            </h1>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
            GPS-locked ground-truth dossier • Auto-saved locally • Direct-to-storage evidence uploads
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={fillSampleVisit}>
            <Sparkles className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Fill Sample
          </Button>
          <Button variant="ghost" size="sm" onClick={resetForm}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
          <Button variant="outline" size="sm" onClick={handleSaveDraft} disabled={savingDraft}>
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {savingDraft ? "Saving..." : "Queue Offline"}
          </Button>
        </div>
      </div>

      {/* Revision / Re-Verification Banner */}
      {initialRevisionFactory && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs space-y-1 ${
            revisionMode === "refresh"
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-rose-300 bg-rose-50 text-rose-950"
          }`}
        >
          <div className="font-bold flex flex-wrap items-center gap-2">
            <span className="font-mono bg-white/80 px-1.5 py-0.5 rounded border border-black/10">
              {initialRevisionFactory.factory_code}
            </span>
            <span>
              {revisionMode === "refresh"
                ? "On-Site 60-Day Re-Verification Mode"
                : `Fix & Resubmit Mode (Revision #${initialRevisionFactory.revision_count + 1})`}
            </span>
          </div>
          {initialRevisionFactory.audit_notes && (
            <p>
              <strong>Admin Feedback:</strong> {initialRevisionFactory.audit_notes}
            </p>
          )}
        </div>
      )}

      {/* Restored draft banner */}
      {restoredFromStorage && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-950">
          <span>
            Resumed your unsaved draft{lastSavedLabel ? ` from ${lastSavedLabel}` : ""}. Photos should be re-attached if page was reloaded.
          </span>
          <button
            type="button"
            onClick={resetForm}
            className="font-bold text-sky-800 hover:underline cursor-pointer"
          >
            Discard draft
          </button>
        </div>
      )}

      {/* Main Responsive Grid */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left Main Wizard Column */}
        <div className="lg:col-span-8 space-y-4">
          {/* Mobile Readiness Strip */}
          <div className="lg:hidden">
            <VisitReadinessPanel
              items={readinessItems}
              score={readinessScore}
              brokerWarnings={brokerWarnings}
              lastSavedLabel={lastSavedLabel}
              payoutBdt={agentPayoutBdt}
              onJumpToStep={moveToStep}
            />
          </div>

          <Stepper steps={stepsMeta} currentStep={step} onSelectStep={moveToStep} />

          {statusMessage && (
            <div
              role={statusMessage.type === "error" ? "alert" : "status"}
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
                statusMessage.type === "ok"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-rose-300 bg-rose-50 text-rose-900"
              }`}
            >
              {statusMessage.type === "ok" ? (
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4.5 w-4.5 shrink-0 text-rose-700 mt-0.5" aria-hidden="true" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Step Card */}
          <section className="rounded-2xl border border-[#d6dfda] bg-white shadow-[0_1px_3px_rgba(6,26,20,0.05)] overflow-hidden">
            {/* Step Content */}
            <div className="p-4 sm:p-6 space-y-5">
              {/* STEP 1: IDENTITY & GPS */}
              {step === 1 && (
                <>
                  <div className="flex items-start gap-3 border-b border-[#edf2ef] pb-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-base sm:text-lg font-extrabold text-slate-950 outline-none"
                      >
                        Identity & Geospatial Gate Lock
                      </h2>
                      <p className="text-xs text-slate-500">
                        Verify exact factory signboard name, industrial cluster, and main gate GPS coordinates.
                      </p>
                    </div>
                  </div>

                  <GPSLock
                    value={gps}
                    onChange={(fix) => {
                      setGps(fix);
                      clearFieldError("gps");
                    }}
                    onDuplicatesChange={setDuplicates}
                    hasValidationError={Boolean(fieldErrors.gps)}
                    maxAccuracyM={maxGpsAccuracyM}
                    duplicateRadiusM={duplicateRadiusM}
                    excludeFactoryId={initialRevisionFactory?.id}
                  />
                  {fieldErrors.gps && (
                    <p className="-mt-3 text-xs font-semibold text-rose-700">{fieldErrors.gps}</p>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label htmlFor="f-name" className="block text-xs font-bold text-slate-800 mb-1.5">
                        Registered Factory Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="f-name"
                        required
                        aria-invalid={Boolean(fieldErrors.registeredName)}
                        aria-describedby={fieldErrors.registeredName ? "f-name-err" : undefined}
                        value={registeredName}
                        onChange={(e) => {
                          setRegisteredName(e.target.value);
                          clearFieldError("registeredName");
                        }}
                        placeholder="e.g., Green Valley Knit Composite Ltd."
                        className={`w-full min-h-[48px] rounded-xl border px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 ${
                          fieldErrors.registeredName
                            ? "border-rose-500 bg-rose-50/40"
                            : "border-slate-300 bg-white focus:border-emerald-600"
                        }`}
                      />
                      {fieldErrors.registeredName && (
                        <p id="f-name-err" className="mt-1 text-xs font-semibold text-rose-700">
                          {fieldErrors.registeredName}
                        </p>
                      )}
                    </div>

                    {/* Entity Classification Cards */}
                    <fieldset className="sm:col-span-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <legend className="text-xs font-bold text-slate-800">
                          Entity Classification (Anti-Broker Filter)
                        </legend>
                        <button
                          type="button"
                          onClick={() => openPropose("entity_classification")}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <PlusCircle className="h-3 w-3" aria-hidden="true" />
                          Propose New
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {taxonomies.entity_classifications.map((item) => {
                          const cls = item.label;
                          const active = entityClass === cls;
                          const isBroker =
                            item.is_broker_risk ||
                            cls.toLowerCase().includes("trading") ||
                            cls.toLowerCase().includes("broker");
                          return (
                            <label
                              key={item.id}
                              className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 cursor-pointer transition-all ${
                                active
                                  ? isBroker
                                    ? "border-rose-500 bg-rose-50 text-rose-950"
                                    : "border-emerald-700 bg-emerald-50/80 text-emerald-950"
                                  : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <input
                                type="radio"
                                name="entityClass"
                                value={cls}
                                checked={active}
                                onChange={() => setEntityClass(cls)}
                                className="mt-0.5 accent-emerald-700"
                              />
                              <span className="text-xs font-semibold leading-snug">
                                <span>{cls}</span>
                                {item.status === "pending" && (
                                  <span className="ml-1.5 inline-flex rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-900">
                                    Pending Admin
                                  </span>
                                )}
                                {isBroker && (
                                  <span className="block text-[10px] font-medium text-rose-700 mt-0.5">
                                    Flagged for Admin broker review
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label htmlFor="f-sector" className="block text-xs font-bold text-slate-800">
                          Primary Manufacturing Sector
                        </label>
                        <button
                          type="button"
                          onClick={() => openPropose("sector")}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <PlusCircle className="h-3 w-3" aria-hidden="true" />
                          Propose New
                        </button>
                      </div>
                      <select
                        id="f-sector"
                        value={sector}
                        onChange={(e) => setSector(e.target.value)}
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      >
                        {taxonomies.sectors.map((s) => (
                          <option key={s.id} value={s.label}>
                            {s.label}
                            {s.status === "pending" ? " (Pending Admin Approval)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label htmlFor="f-cluster" className="block text-xs font-bold text-slate-800">
                          Industrial Cluster / Zone
                        </label>
                        <button
                          type="button"
                          onClick={() => openPropose("industrial_cluster")}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <PlusCircle className="h-3 w-3" aria-hidden="true" />
                          Propose New
                        </button>
                      </div>
                      <select
                        id="f-cluster"
                        value={cluster}
                        onChange={(e) => setCluster(e.target.value)}
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      >
                        {taxonomies.industrial_clusters.map((c) => (
                          <option key={c.id} value={c.label}>
                            {c.label}
                            {c.status === "pending" ? " (Pending Admin Approval)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Workforce Segmented Pills */}
                    <fieldset className="sm:col-span-2 space-y-2">
                      <legend className="text-xs font-bold text-slate-800">Estimated Workforce Size</legend>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                        {WORKFORCE_OPTIONS.map((w) => {
                          const active = workforce === w;
                          return (
                            <button
                              key={w}
                              type="button"
                              onClick={() => setWorkforce(w)}
                              className={`min-h-[40px] rounded-lg border px-2 text-xs font-bold transition-colors cursor-pointer ${
                                active
                                  ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                              }`}
                            >
                              {w}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <div className="sm:col-span-2">
                      <label htmlFor="f-addr" className="block text-xs font-bold text-slate-800 mb-1.5">
                        Physical Gate Address <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        id="f-addr"
                        rows={2}
                        required
                        aria-invalid={Boolean(fieldErrors.address)}
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          clearFieldError("address");
                        }}
                        placeholder="Plot, Road, Mouza, Thana, District (as shown on signboard/utility bill)"
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 ${
                          fieldErrors.address
                            ? "border-rose-500 bg-rose-50/40"
                            : "border-slate-300 bg-white focus:border-emerald-600"
                        }`}
                      />
                      {fieldErrors.address && (
                        <p className="mt-1 text-xs font-semibold text-rose-700">{fieldErrors.address}</p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="f-web" className="block text-xs font-bold text-slate-800 mb-1.5">
                        Website or Facebook Business Page <span className="font-normal text-slate-500">(optional)</span>
                      </label>
                      <input
                        id="f-web"
                        type="url"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://factory.com.bd"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* STEP 2: SOURCING INTEL */}
              {step === 2 && (
                <>
                  <div className="flex items-start gap-3 border-b border-[#edf2ef] pb-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
                      <Globe2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-base sm:text-lg font-extrabold text-slate-950 outline-none"
                      >
                        Buyer-Side Sourcing Intelligence
                      </h2>
                      <p className="text-xs text-slate-500">
                        Powers Global Buyer search & Gemini pgvector RFQ semantic matching (USD market).
                      </p>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <label htmlFor="f-products" className="block text-xs font-bold text-slate-800 mb-1.5">
                        Core Products Manufactured <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        id="f-products"
                        rows={3}
                        required
                        aria-invalid={Boolean(fieldErrors.coreProducts)}
                        value={coreProducts}
                        onChange={(e) => {
                          setCoreProducts(e.target.value);
                          clearFieldError("coreProducts");
                        }}
                        placeholder="Be specific — include GSM, fabric/material type, construction, and finish (e.g., 380 GSM organic cotton fleece hoodies, enzyme-washed cargo trousers, 5-ply export cartons)."
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 ${
                          fieldErrors.coreProducts
                            ? "border-rose-500 bg-rose-50/40"
                            : "border-slate-300 bg-white focus:border-emerald-600"
                        }`}
                      />
                      {fieldErrors.coreProducts && (
                        <p className="mt-1 text-xs font-semibold text-rose-700">{fieldErrors.coreProducts}</p>
                      )}
                    </div>

                    <fieldset className="space-y-2">
                      <legend className="text-xs font-bold text-slate-800">Export Profile</legend>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {EXPORT_STATUS_OPTIONS.map((opt) => {
                          const active = exportStatus === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setExportStatus(opt)}
                              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold leading-tight text-left transition-all cursor-pointer ${
                                active
                                  ? "border-emerald-700 bg-emerald-50 text-emerald-950 shadow-xs"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="f-moq" className="block text-xs font-bold text-slate-800 mb-1.5">
                          MOQ & Standard Lead Time
                        </label>
                        <input
                          id="f-moq"
                          value={moq}
                          onChange={(e) => setMoq(e.target.value)}
                          placeholder="e.g., 1,500 pcs/style • 45 days"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2"
                        />
                      </div>
                      <div>
                        <label htmlFor="f-cap" className="block text-xs font-bold text-slate-800 mb-1.5">
                          Monthly Production Capacity
                        </label>
                        <input
                          id="f-cap"
                          value={capacity}
                          onChange={(e) => setCapacity(e.target.value)}
                          placeholder="e.g., 300,000 pcs/month"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2"
                        />
                      </div>
                    </div>

                    <fieldset className="space-y-2">
                      <div className="flex items-center justify-between">
                        <legend className="text-xs font-bold text-slate-800">Active Export Markets</legend>
                        <span className="text-[11px] font-semibold text-emerald-700">
                          {exportMarkets.length} selected
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {EXPORT_MARKETS.map((m) => {
                          const active = exportMarkets.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => toggleArray(exportMarkets, m, setExportMarkets)}
                              className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                active
                                  ? "border-emerald-700 bg-emerald-700 text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <fieldset className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <legend className="text-xs font-bold text-slate-800">
                          Compliance Certifications Observed
                        </legend>
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] font-semibold text-emerald-700">
                            {certs.length} selected
                          </span>
                          <button
                            type="button"
                            onClick={() => openPropose("certification")}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            <PlusCircle className="h-3 w-3" aria-hidden="true" />
                            Propose New
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {taxonomies.certifications.map((item) => {
                          const c = item.label;
                          const active = certs.includes(c);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleArray(certs, c, setCerts)}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                                active
                                  ? "border-emerald-700 bg-emerald-50 text-emerald-950"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span className="truncate">
                                {c}
                                {item.status === "pending" && " (Pending)"}
                              </span>
                              {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  </div>
                </>
              )}

              {/* STEP 3: VENDOR BUYING SIGNALS */}
              {step === 3 && (
                <>
                  <div className="flex items-start gap-3 border-b border-[#edf2ef] pb-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                      <Wrench className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-base sm:text-lg font-extrabold text-slate-950 outline-none"
                      >
                        Floor Machinery & B2B Buying Signals
                      </h2>
                      <p className="text-xs text-slate-500">
                        Powers Local B2B Vendor leads (solar EPCs, chemicals, machinery, ERP & packaging in BDT).
                      </p>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="space-y-2">
                      <label htmlFor="f-machinery" className="block text-xs font-bold text-slate-800">
                        Machinery Observed on Production Floor
                      </label>
                      <textarea
                        id="f-machinery"
                        rows={2}
                        value={machinery}
                        onChange={(e) => setMachinery(e.target.value)}
                        placeholder="Include brand & count if visible (e.g., 28 Fukuhara circular knitters, 180 Juki sewing lines)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                          Quick-add brand:
                        </span>
                        {MACHINERY_BRANDS.map((brand) => (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => appendMachineryBrand(brand)}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900 cursor-pointer"
                          >
                            + {brand}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="f-materials" className="block text-xs font-bold text-slate-800 mb-1.5">
                        Key Raw Materials & Consumables
                      </label>
                      <input
                        id="f-materials"
                        value={rawMaterials}
                        onChange={(e) => setRawMaterials(e.target.value)}
                        placeholder="e.g., 30/1 combed cotton yarn, reactive dyes, LDPE polybags, kraft liner"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2"
                      />
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="f-power" className="block text-xs font-bold text-slate-800">
                        Power & Roof Profile <span className="font-normal text-slate-500">(Solar EPC signal)</span>
                      </label>
                      <input
                        id="f-power"
                        value={powerProfile}
                        onChange={(e) => setPowerProfile(e.target.value)}
                        placeholder="e.g., 1.2 MW REB + 35,000 sq ft south-facing tin roof"
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 py-2"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {POWER_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setPowerProfile(preset)}
                            className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <fieldset className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <legend className="text-xs font-bold text-slate-800">
                          Immediate Vendor Needs Mentioned
                        </legend>
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] font-semibold text-amber-700">
                            {vendorNeeds.length} tagged
                          </span>
                          <button
                            type="button"
                            onClick={() => openPropose("vendor_need")}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            <PlusCircle className="h-3 w-3" aria-hidden="true" />
                            Propose New
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {taxonomies.vendor_needs.map((item) => {
                          const n = item.label;
                          const active = vendorNeeds.includes(n);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleArray(vendorNeeds, n, setVendorNeeds)}
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                                active
                                  ? "border-amber-500 bg-amber-50 text-amber-950"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span>
                                {n}
                                {item.status === "pending" && (
                                  <span className="ml-1.5 text-[10px] font-bold text-amber-700">
                                    (Pending Admin)
                                  </span>
                                )}
                              </span>
                              {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-600" />}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  </div>
                </>
              )}

              {/* STEP 4: EVIDENCE STUDIO */}
              {step === 4 && (
                <>
                  <div className="flex items-start gap-3 border-b border-[#edf2ef] pb-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Camera className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-base sm:text-lg font-extrabold text-slate-950 outline-none"
                      >
                        Watermarked Evidence Studio
                      </h2>
                      <p className="text-xs text-slate-500">
                        Direct browser-to-storage JPEG uploads (max 1200px) with embedded GPS, Agent ID & Dhaka BST stamp.
                      </p>
                    </div>
                  </div>

                  <CameraCapture
                    factoryName={registeredName}
                    agentCode={agentCode}
                    gpsLat={gps?.lat ?? null}
                    gpsLng={gps?.lng ?? null}
                    gpsAccuracyM={gps?.accuracyM ?? null}
                    photos={photos}
                    onChange={setPhotos}
                    onOcrSuggestion={(s) => setOcrSuggestion(s)}
                  />

                  {ocrSuggestion && (
                    <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                            <Sparkles className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                            <span>
                              AI OCR Extracted ({ocrSuggestion.photo_type === "gate_photo" ? "Signboard" : "Visiting Card"}) •{" "}
                              {Math.round(ocrSuggestion.confidence * 100)}% confidence
                            </span>
                          </div>
                          {ocrSuggestion.raw_note && (
                            <p className="text-[11px] text-emerald-800/80 mt-0.5">{ocrSuggestion.raw_note}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setOcrSuggestion(null)}
                          className="text-[11px] font-bold text-slate-600 hover:underline cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-1.5 text-slate-800 bg-white/80 rounded-xl p-2.5 border border-emerald-200/70">
                        {ocrSuggestion.factory_name && (
                          <div><strong>Factory:</strong> {ocrSuggestion.factory_name}</div>
                        )}
                        {ocrSuggestion.contact_name && (
                          <div><strong>Contact:</strong> {ocrSuggestion.contact_name}</div>
                        )}
                        {ocrSuggestion.phone && (
                          <div><strong>Phone:</strong> {ocrSuggestion.phone}</div>
                        )}
                        {ocrSuggestion.email && (
                          <div><strong>Email:</strong> {ocrSuggestion.email}</div>
                        )}
                        {ocrSuggestion.physical_address && (
                          <div className="sm:col-span-2"><strong>Address:</strong> {ocrSuggestion.physical_address}</div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            if (ocrSuggestion.factory_name) setRegisteredName(ocrSuggestion.factory_name);
                            if (ocrSuggestion.physical_address) setAddress(ocrSuggestion.physical_address);
                            if (ocrSuggestion.website) setWebsite(ocrSuggestion.website);
                            setStatusMessage({ type: "ok", text: "Applied OCR details to Factory Identity (Step 1)." });
                          }}
                        >
                          Apply to Identity
                        </Button>
                        {ocrSuggestion.contact_name && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (ocrSuggestion.contact_name) setCommName(ocrSuggestion.contact_name);
                              if (ocrSuggestion.designation) setCommRole(ocrSuggestion.designation);
                              if (ocrSuggestion.phone) setCommPhone(ocrSuggestion.phone);
                              if (ocrSuggestion.email) setCommEmail(ocrSuggestion.email);
                              setStatusMessage({ type: "ok", text: "Applied OCR details to Commercial Contact (Step 5)." });
                            }}
                          >
                            Apply to Commercial
                          </Button>
                        )}
                        {ocrSuggestion.contact_name && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (ocrSuggestion.contact_name) setProcName(ocrSuggestion.contact_name);
                              if (ocrSuggestion.designation) setProcRole(ocrSuggestion.designation);
                              if (ocrSuggestion.phone) setProcPhone(ocrSuggestion.phone);
                              if (ocrSuggestion.email) setProcEmail(ocrSuggestion.email);
                              setStatusMessage({ type: "ok", text: "Applied OCR details to Procurement Contact (Step 5)." });
                            }}
                          >
                            Apply to Procurement
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* STEP 5: CONTACTS, OPT-IN & REVIEW */}
              {step === 5 && (
                <>
                  <div className="flex items-start gap-3 border-b border-[#edf2ef] pb-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <Users className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2
                        ref={headingRef}
                        tabIndex={-1}
                        className="text-base sm:text-lg font-extrabold text-slate-950 outline-none"
                      >
                        Separated Contacts, Opt-In & Final Review
                      </h2>
                      <p className="text-xs text-slate-500">
                        Anti-spam isolation ensures Global Buyers and Local Vendors never spam the same phone line.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    {/* Commercial Export Contact */}
                    <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-sky-200/70 pb-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-sky-900">
                          Commercial / Export
                        </span>
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                          Global Buyers
                        </span>
                      </div>

                      <div>
                        <label htmlFor="comm-name" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Full Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="comm-name"
                          value={commName}
                          onChange={(e) => {
                            setCommName(e.target.value);
                            clearFieldError("commName");
                          }}
                          placeholder="e.g., Rafiqul Islam"
                          className={`w-full min-h-[44px] rounded-xl border bg-white px-3 text-sm ${
                            fieldErrors.commName ? "border-rose-500" : "border-slate-300"
                          }`}
                        />
                        {fieldErrors.commName && (
                          <p className="mt-1 text-[11px] font-semibold text-rose-700">{fieldErrors.commName}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="comm-role" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Designation
                        </label>
                        <input
                          id="comm-role"
                          value={commRole}
                          onChange={(e) => setCommRole(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label htmlFor="comm-phone" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Direct Mobile / WhatsApp <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="comm-phone"
                          type="tel"
                          value={commPhone}
                          onChange={(e) => {
                            setCommPhone(e.target.value);
                            clearFieldError("commPhone");
                          }}
                          placeholder="+8801XXXXXXXXX"
                          className={`w-full min-h-[44px] rounded-xl border bg-white px-3 text-sm font-mono ${
                            fieldErrors.commPhone ? "border-rose-500" : "border-slate-300"
                          }`}
                        />
                        {fieldErrors.commPhone && (
                          <p className="mt-1 text-[11px] font-semibold text-rose-700">{fieldErrors.commPhone}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="comm-email" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Email Address
                        </label>
                        <input
                          id="comm-email"
                          type="email"
                          value={commEmail}
                          onChange={(e) => setCommEmail(e.target.value)}
                          placeholder="export@factory.com.bd"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                        />
                      </div>
                    </div>

                    {/* Procurement Vendor Contact */}
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-emerald-200/70 pb-2">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                          Procurement / Purchase
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          B2B Vendors
                        </span>
                      </div>

                      <div>
                        <label htmlFor="proc-name" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Full Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="proc-name"
                          value={procName}
                          onChange={(e) => {
                            setProcName(e.target.value);
                            clearFieldError("procName");
                          }}
                          placeholder="e.g., Kamrul Hasan"
                          className={`w-full min-h-[44px] rounded-xl border bg-white px-3 text-sm ${
                            fieldErrors.procName ? "border-rose-500" : "border-slate-300"
                          }`}
                        />
                        {fieldErrors.procName && (
                          <p className="mt-1 text-[11px] font-semibold text-rose-700">{fieldErrors.procName}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="proc-role" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Designation
                        </label>
                        <input
                          id="proc-role"
                          value={procRole}
                          onChange={(e) => setProcRole(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label htmlFor="proc-phone" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Direct Mobile / WhatsApp <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="proc-phone"
                          type="tel"
                          value={procPhone}
                          onChange={(e) => {
                            setProcPhone(e.target.value);
                            clearFieldError("procPhone");
                          }}
                          placeholder="+8801XXXXXXXXX"
                          className={`w-full min-h-[44px] rounded-xl border bg-white px-3 text-sm font-mono ${
                            fieldErrors.procPhone ? "border-rose-500" : "border-slate-300"
                          }`}
                        />
                        {fieldErrors.procPhone && (
                          <p className="mt-1 text-[11px] font-semibold text-rose-700">{fieldErrors.procPhone}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="proc-email" className="block text-[11px] font-bold text-slate-700 mb-1">
                          Email Address
                        </label>
                        <input
                          id="proc-email"
                          type="email"
                          value={procEmail}
                          onChange={(e) => setProcEmail(e.target.value)}
                          placeholder="purchase@factory.com.bd"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Same phone warning */}
                  {commPhone.replace(/\D/g, "").length >= 10 &&
                    commPhone.replace(/\D/g, "") === procPhone.replace(/\D/g, "") && (
                      <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                        <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          Both contacts use the exact same phone number. Direct manufacturers typically separate Commercial Export and Procurement desks — identical numbers elevate broker risk during Admin audit.
                        </span>
                      </div>
                    )}

                  {/* 60-Day WhatsApp Opt-In Card */}
                  <label className="block rounded-2xl border border-[#d6dfda] bg-[#f8fbfa] p-4 cursor-pointer hover:border-emerald-300 transition-colors">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={waOptIn === "Yes"}
                        onChange={(e) => setWaOptIn(e.target.checked ? "Yes" : "No")}
                        className="mt-1 h-4.5 w-4.5 accent-emerald-700"
                      />
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-2">
                          <MessageCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          <span className="text-sm font-bold text-slate-900">
                            60-Day WhatsApp Freshness Opt-In
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Manager consents to receive a polite Bangla/Banglish capacity check-in from{" "}
                          <strong className="text-slate-900">UtpadonIndex Verified</strong> every 60 days (replies via text or voice note).
                        </p>
                        <div className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-[11px] text-slate-700 italic">
                          &ldquo;Assalamu Alaikum, UtpadonIndex Verified theke bolchi — ekhon ki production slot open ache? Kono notun machinery ba solar lagbe? Voice note ba text-e reply korun.&rdquo;
                        </div>
                      </div>
                    </div>
                  </label>

                  {/* Pre-Submission Summary Table */}
                  <div className="rounded-2xl border border-[#e6ede9] bg-white overflow-hidden">
                    <div className="bg-slate-50 px-4 py-2.5 border-b border-[#e6ede9] text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Pre-Submission Summary
                    </div>
                    <dl className="divide-y divide-[#edf2ef] text-xs">
                      {[
                        {
                          label: "Factory & Cluster",
                          val: registeredName ? `${registeredName} (${cluster})` : "Missing",
                          step: 1,
                        },
                        {
                          label: "GPS Pin",
                          val: gps
                            ? `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} (±${gps.accuracyM}m)`
                            : "Not locked",
                          step: 1,
                        },
                        {
                          label: "Products & Certs",
                          val: `${coreProducts.slice(0, 60) || "Missing"} • ${certs.length} cert(s)`,
                          step: 2,
                        },
                        {
                          label: "Machinery & Needs",
                          val: `${machinery.slice(0, 50) || "None logged"} • ${vendorNeeds.length} need(s)`,
                          step: 3,
                        },
                        {
                          label: "Watermarked Evidence",
                          val: `${photos.length} photo(s) attached (${requiredPhotoCount}/3 required)`,
                          step: 4,
                        },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                          <dt className="font-semibold text-slate-500 shrink-0">{row.label}</dt>
                          <dd className="flex items-center gap-2 min-w-0">
                            <span className="text-slate-900 font-medium truncate">{row.val}</span>
                            <button
                              type="button"
                              onClick={() => moveToStep(row.step)}
                              aria-label={`Edit ${row.label}`}
                              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-700 hover:underline shrink-0 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </button>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </>
              )}
            </div>

            {/* Footer Action Bar */}
            <div className="sticky bottom-16 sm:static flex items-center justify-between gap-3 border-t border-[#e6ede9] bg-[#f8fbfa] px-4 py-3.5 sm:px-6">
              <Button
                variant="outline"
                onClick={() => moveToStep(Math.max(1, step - 1))}
                disabled={step === 1}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>

              <div className="text-[11px] font-mono text-slate-500 hidden sm:block">
                Step {step} of 5
              </div>

              {step < 5 ? (
                <Button onClick={handleNext} size="md">
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button onClick={handleSubmit} disabled={submitting} size="lg">
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {submitting ? "Submitting..." : "Submit for Audit"}
                </Button>
              )}
            </div>
          </section>
        </div>

        {/* Right Sticky Telemetry Sidebar (Desktop) */}
        <div className="hidden lg:block lg:col-span-4">
          <VisitReadinessPanel
            items={readinessItems}
            score={readinessScore}
            brokerWarnings={brokerWarnings}
            lastSavedLabel={lastSavedLabel}
            payoutBdt={agentPayoutBdt}
            onJumpToStep={moveToStep}
          />
        </div>
      </div>

      {/* Agent Proposal Modal */}
      <ModalDialog
        open={Boolean(proposeCategory)}
        onClose={() => setProposeCategory(null)}
        title={
          proposeCategory
            ? `Propose New ${TAXONOMY_CATEGORY_LABELS[proposeCategory].singular}`
            : "Propose New Option"
        }
        description="Your proposal stays visible only to you and Admin until approved. Once approved, it appears across Vendor, Buyer, and Agent portals."
      >
        <form onSubmit={handleSubmitProposal} className="space-y-4">
          <div>
            <label htmlFor="prop-label" className="block text-xs font-bold text-slate-700 mb-1">
              Proposed Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="prop-label"
              required
              autoFocus
              value={proposeLabel}
              onChange={(e) => setProposeLabel(e.target.value)}
              placeholder={
                proposeCategory
                  ? TAXONOMY_CATEGORY_LABELS[proposeCategory].placeholder
                  : "Enter option name"
              }
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prop-desc" className="block text-xs font-bold text-slate-700 mb-1">
              Why should Admin add this? <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <textarea
              id="prop-desc"
              rows={2}
              value={proposeDesc}
              onChange={(e) => setProposeDesc(e.target.value)}
              placeholder="e.g., Multiple verified plants observed in this industrial zone..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          {proposeCategory === "entity_classification" && (
            <label className="flex items-center gap-2 text-xs font-semibold text-rose-800 cursor-pointer">
              <input
                type="checkbox"
                checked={proposeBrokerRisk}
                onChange={(e) => setProposeBrokerRisk(e.target.checked)}
                className="accent-rose-600"
              />
              Mark as Broker / Trading Risk (requires Admin scrutiny)
            </label>
          )}
          {proposeError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {proposeError}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setProposeCategory(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={proposing}>
              {proposing ? "Submitting..." : "Submit for Admin Approval"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
