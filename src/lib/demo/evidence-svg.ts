/**
 * Generates crisp, realistic watermarked SVG data-URI evidence placeholders for
 * the Admin Audit split-screen view when running in Demo Mode without Storage buckets.
 */
export function buildEvidenceSvgDataUri(params: {
  factoryCode: string;
  factoryName: string;
  evidenceType: "gate_photo" | "floor_photo" | "visiting_card" | "certificate";
  gpsLat: number;
  gpsLng: number;
  accuracyM: number;
  agentCode: string;
  capturedAt: string;
  accentNote?: string;
}): string {
  const palettes: Record<typeof params.evidenceType, { bg1: string; bg2: string; label: string; icon: string }> = {
    gate_photo: {
      bg1: "#1e293b",
      bg2: "#0f172a",
      label: "MAIN GATE SIGNBOARD",
      icon: `<rect x="110" y="95" width="380" height="145" rx="8" fill="#334155" stroke="#64748b" stroke-width="3"/><rect x="150" y="120" width="300" height="46" rx="4" fill="#065f46" opacity="0.9"/><text x="300" y="149" font-family="sans-serif" font-size="16" font-weight="700" fill="#ecfdf5" text-anchor="middle">${escapeXml(params.factoryName.slice(0, 26))}</text><rect x="235" y="178" width="130" height="62" fill="#475569"/>`,
    },
    floor_photo: {
      bg1: "#1c2532",
      bg2: "#0f172a",
      label: "PRODUCTION FLOOR",
      icon: `<g opacity="0.9"><rect x="70" y="145" width="100" height="55" rx="6" fill="#334155" stroke="#10b981" stroke-width="2"/><rect x="195" y="145" width="100" height="55" rx="6" fill="#334155" stroke="#10b981" stroke-width="2"/><rect x="320" y="145" width="100" height="55" rx="6" fill="#334155" stroke="#10b981" stroke-width="2"/><rect x="445" y="145" width="85" height="55" rx="6" fill="#334155" stroke="#10b981" stroke-width="2"/><line x1="50" y1="205" x2="550" y2="205" stroke="#475569" stroke-width="3"/><circle cx="120" cy="110" r="14" fill="#f59e0b" opacity="0.3"/><circle cx="300" cy="110" r="14" fill="#f59e0b" opacity="0.3"/><circle cx="480" cy="110" r="14" fill="#f59e0b" opacity="0.3"/></g>`,
    },
    visiting_card: {
      bg1: "#27272a",
      bg2: "#18181b",
      label: "VISITING CARD (OCR)",
      icon: `<rect x="130" y="88" width="340" height="175" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><rect x="130" y="88" width="12" height="175" rx="4" fill="#047857"/><text x="162" y="132" font-family="sans-serif" font-size="16" font-weight="700" fill="#0f172a">${escapeXml(params.factoryName.slice(0, 24))}</text><line x1="162" y1="146" x2="430" y2="146" stroke="#cbd5e1" stroke-width="1.5"/><text x="162" y="176" font-family="monospace" font-size="12" fill="#334155">${escapeXml(params.accentNote || "Direct Factory • Export & Domestic")}</text><text x="162" y="202" font-family="monospace" font-size="11" fill="#64748b">ID: ${escapeXml(params.factoryCode)} • OCR VERIFIED</text><rect x="380" y="216" width="66" height="28" rx="4" fill="#ecfdf5" stroke="#10b981"/><text x="413" y="234" font-family="sans-serif" font-size="9" font-weight="700" fill="#047857" text-anchor="middle">SCANNED</text>`,
    },
    certificate: {
      bg1: "#1f2937",
      bg2: "#111827",
      label: "COMPLIANCE CERTIFICATE",
      icon: `<rect x="155" y="72" width="290" height="200" rx="6" fill="#fffbeb" stroke="#d97706" stroke-width="3"/><text x="300" y="112" font-family="serif" font-size="15" font-weight="700" fill="#78350f" text-anchor="middle">CERTIFICATE OF COMPLIANCE</text><line x1="195" y1="124" x2="405" y2="124" stroke="#d97706" stroke-width="1.5"/><text x="300" y="156" font-family="sans-serif" font-size="13" font-weight="700" fill="#1f2937" text-anchor="middle">${escapeXml(params.factoryName.slice(0, 24))}</text><text x="300" y="182" font-family="monospace" font-size="11" fill="#4b5563" text-anchor="middle">${escapeXml(params.accentNote || "ISO / BSCI / OEKO-TEX")}</text><circle cx="300" cy="228" r="22" fill="#d97706" opacity="0.2" stroke="#d97706" stroke-width="2"/><text x="300" y="232" font-family="sans-serif" font-size="10" font-weight="700" fill="#92400e" text-anchor="middle">VALID</text>`,
    },
  };

  const p = palettes[params.evidenceType];
  const dateStr = params.capturedAt.slice(0, 16).replace("T", " ") + " BST";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 380" width="600" height="380">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p.bg1}"/>
        <stop offset="100%" stop-color="${p.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="600" height="380" fill="url(#bg)"/>
    <rect x="18" y="18" width="170" height="24" rx="12" fill="rgba(16,185,129,0.18)" stroke="#10b981" stroke-width="1"/>
    <text x="103" y="34" font-family="monospace" font-size="10" font-weight="700" fill="#6ee7b7" text-anchor="middle">${p.label}</text>
    <text x="580" y="34" font-family="monospace" font-size="11" fill="#94a3b8" text-anchor="end">${escapeXml(params.factoryCode)}</text>
    ${p.icon}
    <rect x="0" y="318" width="600" height="62" fill="rgba(6,36,28,0.92)"/>
    <rect x="0" y="318" width="600" height="3" fill="#10b981"/>
    <text x="18" y="343" font-family="monospace" font-size="11" font-weight="700" fill="#6ee7b7">UTPADONINDEX VERIFIED  |  ${p.label}  |  ${escapeXml(params.factoryName.slice(0, 26))}</text>
    <text x="18" y="365" font-family="monospace" font-size="10" fill="#ecfdf5">${params.gpsLat.toFixed(5)}, ${params.gpsLng.toFixed(5)} (±${params.accuracyM}m)  |  ${escapeXml(params.agentCode)}  |  ${escapeXml(dateStr)}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
