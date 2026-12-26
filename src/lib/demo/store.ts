import {
  DEFAULT_SEED_ROLES,
  SUPER_ADMIN_SLUG,
} from "@/lib/rbac";
import {
  CERTIFICATIONS,
  DEMO_ACCOUNTS,
  ENTITY_CLASSIFICATIONS,
  INDUSTRIAL_CLUSTERS,
  SECTORS,
  VENDOR_NEEDS,
  type AdminAuditLog,
  type AgentPayout,
  type ContactPurpose,
  type ContactUnlockRecord,
  type CreditTransaction,
  type CreditWallet,
  type Factory,
  type FactoryContact,
  type FactoryEvidence,
  type FactoryWithContacts,
  type InspectionRequest,
  type MaskedFactoryContact,
  type PlatformSettings,
  type Profile,
  type RbacRole,
  type TaxonomyCategory,
  type TaxonomyOption,
  type UserRbacAssignment,
  type VerificationStatus,
  type WhatsAppRefreshLog,
} from "@/types/domain";
import { deterministicEmbedding } from "@/lib/ai/embeddings";
import { buildEvidenceSvgDataUri } from "./evidence-svg";
import { haversineMeters, maskEmail, maskPhone } from "@/lib/utils";
import { AGENT_PAYOUT_PER_VISIT_BDT, VENDOR_SPAM_CAP_30D } from "@/lib/billing/credits";

export interface DemoStoreState {
  sequence: number;
  profiles: Profile[];
  factories: Factory[];
  contacts: FactoryContact[];
  evidence: FactoryEvidence[];
  payouts: AgentPayout[];
  wallets: CreditWallet[];
  transactions: CreditTransaction[];
  unlocks: Array<{
    id: string;
    user_id: string;
    factory_id: string;
    contact_id: string;
    credits_spent: number;
    unlocked_at: string;
  }>;
  whatsappLogs: WhatsAppRefreshLog[];
  inspections: InspectionRequest[];
  taxonomyOptions: TaxonomyOption[];
  rbacRoles: RbacRole[];
  userRoleAssignments: UserRbacAssignment[];
  platformSettings: PlatformSettings;
  adminAuditLogs: AdminAuditLog[];
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function daysFromNowIso(days: number): string {
  return new Date(Date.now() + days * 86400 * 1000).toISOString();
}

function createInitialStore(): DemoStoreState {
  const now = new Date().toISOString();

  const profiles: Profile[] = [
    {
      ...DEMO_ACCOUNTS.agent,
      role: "agent",
      is_active: true,
      primary_cluster: "Gazipur (Konabari / Sreepur)",
      payout_method: "bkash",
      payout_account: "+8801711223344",
      payout_account_name: "Tanvir Hossain",
      daily_visit_target: 5,
      created_at: daysAgoIso(90),
    },
    { ...DEMO_ACCOUNTS.admin, role: "admin", is_active: true, created_at: daysAgoIso(120) },
    { ...DEMO_ACCOUNTS.vendor, role: "vendor", is_active: true, created_at: daysAgoIso(45) },
    { ...DEMO_ACCOUNTS.buyer, role: "buyer", is_active: true, created_at: daysAgoIso(30) },
    {
      id: "11111111-1111-4111-8111-111111111105",
      email: "ops@utpadonindex.com",
      full_name: "Rafiq Ahmed",
      company_name: "UtpadonIndex Operations",
      phone: "+8801711000002",
      role: "admin",
      is_active: true,
      created_at: daysAgoIso(80),
    },
    {
      id: "11111111-1111-4111-8111-111111111106",
      email: "auditor@utpadonindex.com",
      full_name: "Sadia Islam",
      company_name: "UtpadonIndex Audit Desk",
      phone: "+8801711000003",
      role: "admin",
      is_active: true,
      created_at: daysAgoIso(60),
    },
    {
      id: "11111111-1111-4111-8111-111111111107",
      email: "kamrul.agent@utpadonindex.com",
      full_name: "Kamrul Hasan",
      company_name: "UtpadonIndex Field Ops (Chattogram)",
      phone: "+8801711223399",
      agent_code: "UIX-AGT-09",
      role: "agent",
      is_active: true,
      created_at: daysAgoIso(55),
    },
  ];

  const seedFactories: Array<{
    id: string;
    code: string;
    name: string;
    classification: string;
    sector: string;
    cluster: string;
    address: string;
    workforce: string;
    web: string;
    lat: number;
    lng: number;
    acc: number;
    products: string;
    exportStatus: string;
    markets: string[];
    moq: string;
    capacity: string;
    certs: string[];
    machinery: string;
    materials: string;
    needs: string[];
    power: string;
    risk: number;
    optIn: string;
    verifiedDaysAgo: number;
    refreshDueInDays: number;
    status: VerificationStatus;
    auditNotes: string | null;
    expContact: { name: string; role: string; phone: string; email: string; unlocks: number };
    procContact: { name: string; role: string; phone: string; email: string; unlocks: number };
    aiOverrides?: {
      ocrName?: string;
      ocrAddress?: string;
      ocrCerts?: string[];
      reasons?: string[];
      summary?: string;
    };
  }> = [
    {
      id: "fac-00001",
      code: "UIX-00001",
      name: "Apex Knit Composite Ltd.",
      classification: "Export-Oriented Vertical Mill",
      sector: "Knitwear & RMG",
      cluster: "Gazipur (Konabari / Sreepur)",
      address: "Plot 42, Konabari BSCIC Road, Gazipur 1700",
      workforce: "1,200 - 1,800",
      web: "https://apexknit-demo.com.bd",
      lat: 23.9999,
      lng: 90.3198,
      acc: 12,
      products: "Heavyweight organic cotton hoodies (320-450 GSM), fleece joggers, ring-spun crew neck T-shirts",
      exportStatus: "Direct Exporter (85% EU/US)",
      markets: ["EU (Germany / Netherlands / France)", "USA", "UK"],
      moq: "1,500 pcs/style • 45 days",
      capacity: "420,000 pcs/month",
      certs: ["GOTS Organic", "OEKO-TEX Standard 100", "BSCI / amfori", "LEED Gold/Platinum"],
      machinery: "38 Fukuhara circular knitting, 240 Juki/Brother sewing lines, 6 Sclavos dyeing vessels",
      materials: "30/1 & 24/1 GOTS organic cotton yarn, recycled polyester fleece, YKK zippers",
      needs: ["Rooftop Solar EPC", "ERP / Production Software", "Dyes & Specialty Chemicals"],
      power: "1.8 MW gas generator + 45,000 sq ft south-facing tin roof",
      risk: 0.06,
      optIn: "Yes",
      verifiedDaysAgo: 18,
      refreshDueInDays: 42,
      status: "approved",
      auditNotes: "Gate signboard, floor knitting machines, and GOTS cert verified.",
      expContact: { name: "Rafiqul Islam", role: "Head of Merchandising", phone: "+8801711882201", email: "exports@apexknit-demo.com.bd", unlocks: 3 },
      procContact: { name: "Kamrul Hasan", role: "AGM Procurement", phone: "+8801711882202", email: "procurement@apexknit-demo.com.bd", unlocks: 4 },
    },
    {
      id: "fac-00002",
      code: "UIX-00002",
      name: "Meghna Denim & Wash Mill",
      classification: "Export-Oriented Vertical Mill",
      sector: "Woven Denim & Trousers",
      cluster: "Savar / Ashulia",
      address: "Mouza Zirabo, Ashulia Highway, Savar, Dhaka 1341",
      workforce: "2,000+",
      web: "https://meghnadenim-demo.com.bd",
      lat: 23.9025,
      lng: 90.2981,
      acc: 15,
      products: "Stretch selvedge denim jeans, ozone-washed cargo trousers, enzyme-washed workwear jackets",
      exportStatus: "Direct Exporter (90%)",
      markets: ["USA", "EU (Germany / Netherlands / France)", "Canada"],
      moq: "2,000 pcs/wash • 55 days",
      capacity: "550,000 pcs/month",
      certs: ["SEDEX SMETA", "WRAP", "GRS Recycled", "ISO 14001"],
      machinery: "48 Toyota air-jet looms, 18 Tonello ozone washing machines, Jeanologia laser finishers",
      materials: "Recycled indigo cotton warp, elastane weft, copper rivets, reactive dyes",
      needs: ["ETP / Water Treatment Plant", "Boiler & Steam Efficiency", "Rooftop Solar EPC"],
      power: "2.4 MW REB + Captive gas, 68,000 sq ft RCC flat roof",
      risk: 0.09,
      optIn: "Yes",
      verifiedDaysAgo: 62,
      refreshDueInDays: -2,
      status: "approved",
      auditNotes: "Due for 60-day WhatsApp refresh wave.",
      expContact: { name: "Sadia Afrin", role: "Director Commercial", phone: "+8801712445501", email: "sales@meghnadenim-demo.com.bd", unlocks: 5 },
      procContact: { name: "Mizanur Rahman", role: "Senior Purchase Manager", phone: "+8801712445502", email: "purchase@meghnadenim-demo.com.bd", unlocks: 8 }, // Demonstrates anti-spam cooldown!
    },
    {
      id: "fac-00003",
      code: "UIX-00003",
      name: "Padma Poly & Corrugation Ltd.",
      classification: "Direct Manufacturer (Own Factory)",
      sector: "Plastics & Packaging",
      cluster: "BSCIC Tongi",
      address: "Plot B-17, BSCIC Industrial Estate, Tongi, Gazipur",
      workforce: "250 - 500",
      web: "https://padmapoly-demo.com.bd",
      lat: 23.8972,
      lng: 90.4023,
      acc: 9,
      products: "FSC export master cartons (5-ply/7-ply), LDPE garment polybags, HDPE rigid bottles & food tubs",
      exportStatus: "Deemed Exporter (RMG Supply Chain)",
      markets: ["Domestic Only", "Middle East / GCC"],
      moq: "5,000 pcs • 12 days",
      capacity: "1,200 metric tons/month",
      certs: ["FSC Mix", "BRCGS Packaging", "ISO 9001:2015"],
      machinery: "2 automated BHS 5-ply corrugators, 14 Haitian injection molding presses, 6 blown-film extruders",
      materials: "Virgin kraft liner, recycled testliner, LDPE/HDPE resin granules, water-based flexo inks",
      needs: ["Industrial Machinery Upgrade", "Forklift & Warehouse Racking", "Rooftop Solar EPC"],
      power: "850 kW substation, 28,000 sq ft steel shed roof",
      risk: 0.05,
      optIn: "Yes",
      verifiedDaysAgo: 24,
      refreshDueInDays: 36,
      status: "approved",
      auditNotes: "Clean BRCGS hygiene floor observed.",
      expContact: { name: "Imran Chowdhury", role: "Head of Key Accounts", phone: "+8801811334401", email: "export@padmapoly-demo.com.bd", unlocks: 2 },
      procContact: { name: "Shafiqul Alam", role: "Supply Chain Lead", phone: "+8801811334402", email: "buy@padmapoly-demo.com.bd", unlocks: 2 },
    },
    {
      id: "fac-00004",
      code: "UIX-00004",
      name: "Bengal Craft Tannery & Footwear",
      classification: "Export-Oriented Vertical Mill",
      sector: "Leather & Footwear",
      cluster: "Hemayetpur Tannery Estate",
      address: "Plot L-29, BSCIC Tannery Industrial City, Hemayetpur, Savar",
      workforce: "600 - 900",
      web: "https://bengalcraft-demo.com.bd",
      lat: 23.7885,
      lng: 90.2641,
      acc: 18,
      products: "Full-grain cowhide Goodyear-welted boots, vegetable-tanned leather totes, belts & minimalist wallets",
      exportStatus: "Direct Exporter (95% EU/Japan)",
      markets: ["EU (Germany / Netherlands / France)", "Japan", "USA"],
      moq: "500 pairs / 300 bags • 50 days",
      capacity: "85,000 pairs/month",
      certs: ["LWG Gold Rated", "BSCI / amfori", "ISO 14001"],
      machinery: "22 Italian rotary tanning drums, 4 DESMA direct-injection lines, Atom CNC leather cutters",
      materials: "Raw wet-blue cowhide, chrome-free veg-tan extracts, Italian finishing waxes, rubber outsoles",
      needs: ["Dyes & Specialty Chemicals", "ETP / Water Treatment Plant", "ERP / Production Software"],
      power: "1.2 MW REB + diesel backup, 32,000 sq ft RCC roof",
      risk: 0.08,
      optIn: "Yes",
      verifiedDaysAgo: 66,
      refreshDueInDays: -6,
      status: "approved",
      auditNotes: "LWG certificate matched OCR output.",
      expContact: { name: "Farhana Yasmin", role: "VP Export Business", phone: "+8801715667701", email: "trade@bengalcraft-demo.com.bd", unlocks: 4 },
      procContact: { name: "Anwar Hossain", role: "Procurement Manager", phone: "+8801715667702", email: "procurement@bengalcraft-demo.com.bd", unlocks: 3 },
    },
    {
      id: "fac-00005",
      code: "UIX-00005",
      name: "Shitalakshya Home Tex Mills",
      classification: "Direct Manufacturer (Own Factory)",
      sector: "Home Textiles",
      cluster: "Narsingdi (Madhabdi)",
      address: "Madhabdi Textile Zone, Dhaka-Sylhet Highway, Narsingdi",
      workforce: "900 - 1,200",
      web: "https://shitalakshya-demo.com.bd",
      lat: 23.8543,
      lng: 90.6685,
      acc: 21,
      products: "600 GSM combed cotton terry towels, hotel bathrobes, percale organic bed sheets & duvet covers",
      exportStatus: "Direct Exporter (80% EU/UK)",
      markets: ["UK", "EU (Germany / Netherlands / France)", "Australia"],
      moq: "1,000 sets • 40 days",
      capacity: "310 metric tons/month",
      certs: ["OEKO-TEX Standard 100", "GOTS Organic", "SEDEX SMETA"],
      machinery: "64 Picanol terry air-jet looms, Benninger continuous bleaching & dyeing range, automated hem lines",
      materials: "Combed 16/1 & 20/2 cotton yarn, reactive vat dyes, hydrogen peroxide, recycled satin trims",
      needs: ["Rooftop Solar EPC", "Dyes & Specialty Chemicals", "Boiler & Steam Efficiency"],
      power: "1.5 MW gas generator, 52,000 sq ft industrial roof",
      risk: 0.07,
      optIn: "Yes",
      verifiedDaysAgo: 12,
      refreshDueInDays: 48,
      status: "approved",
      auditNotes: "Verified vertical weaving + dyeing floor.",
      expContact: { name: "Tariqul Islam", role: "GM Marketing & Export", phone: "+8801911220011", email: "gm@shitalakshya-demo.com.bd", unlocks: 2 },
      procContact: { name: "Nasir Uddin", role: "Head of Sourcing", phone: "+8801911220012", email: "sourcing@shitalakshya-demo.com.bd", unlocks: 1 },
    },
    {
      id: "fac-00006",
      code: "UIX-00006",
      name: "Karnaphuli Green Jute Works",
      classification: "Direct Manufacturer (Own Factory)",
      sector: "Jute & Eco-Bags",
      cluster: "Narayanganj (Fatullah / BSCIC)",
      address: "Plot 9, Fatullah Industrial Area, Narayanganj 1421",
      workforce: "400 - 650",
      web: "https://karnaphulijute-demo.com.bd",
      lat: 23.6438,
      lng: 90.4876,
      acc: 14,
      products: "Laminated jute shopping totes, promotional cotton-jute canvas bags, biodegradable coffee sacks",
      exportStatus: "Direct Exporter (90%)",
      markets: ["EU (Germany / Netherlands / France)", "Japan", "Australia", "UK"],
      moq: "2,500 pcs • 35 days",
      capacity: "280,000 bags/month",
      certs: ["GOTS Organic", "SEDEX SMETA", "FSC Mix"],
      machinery: "36 jute Hessian looms, LDPE lamination line, 120 heavy-duty Juki walking-foot sewing machines",
      materials: "Raw golden Bangla jute fiber, unbleached canvas, azo-free screen printing inks, cotton webbing",
      needs: ["Corrugated & Poly Packaging", "CCTV & Fire Safety Compliance", "ERP / Production Software"],
      power: "600 kW REB, 22,000 sq ft tin shed roof",
      risk: 0.11,
      optIn: "Yes",
      verifiedDaysAgo: 29,
      refreshDueInDays: 31,
      status: "approved",
      auditNotes: "Direct loom hall and print table confirmed.",
      expContact: { name: "Nabila Rahman", role: "Export Manager", phone: "+8801714998811", email: "nabila@karnaphulijute-demo.com.bd", unlocks: 1 },
      procContact: { name: "Ashraful Karim", role: "Purchase Officer", phone: "+8801714998812", email: "purchase@karnaphulijute-demo.com.bd", unlocks: 2 },
    },
    {
      id: "fac-00007",
      code: "UIX-00007",
      name: "Chattogram Precision Engineering",
      classification: "OEM / Contract Manufacturer",
      sector: "Light Engineering",
      cluster: "Chattogram EPZ",
      address: "Sector 4, Plot 18, Chattogram EPZ, Chattogram 4223",
      workforce: "180 - 300",
      web: "https://ctgprecision-demo.com.bd",
      lat: 22.2951,
      lng: 91.7782,
      acc: 11,
      products: "CNC-machined bicycle frames, industrial stainless fasteners, OEM textile spare shafts & die molds",
      exportStatus: "Direct Exporter (65%)",
      markets: ["EU (Germany / Netherlands / France)", "Japan", "Middle East / GCC"],
      moq: "500 units • 30 days",
      capacity: "45,000 parts/month",
      certs: ["ISO 9001:2015", "ISO 14001"],
      machinery: "12 Haas 5-axis CNC machining centers, Mazak turning lathes, robotic TIG welding cells, powder coat booth",
      materials: "6061 aluminum tubing, SS304/316 rods, mild steel coils, electrostatic powder coatings",
      needs: ["Rooftop Solar EPC", "Industrial Machinery Upgrade", "Forklift & Warehouse Racking"],
      power: "1.0 MW EPZ feeder, 26,000 sq ft flat steel roof",
      risk: 0.04,
      optIn: "No",
      verifiedDaysAgo: 15,
      refreshDueInDays: 45,
      status: "approved",
      auditNotes: "EPZ entry verified via gate pass.",
      expContact: { name: "Rezaul Karim", role: "Head of OEM Sales", phone: "+8801819223311", email: "oem@ctgprecision-demo.com.bd", unlocks: 1 },
      procContact: { name: "Tanmay Das", role: "Materials Manager", phone: "+8801819223312", email: "materials@ctgprecision-demo.com.bd", unlocks: 0 },
    },
    {
      id: "fac-00008",
      code: "UIX-00008",
      name: "Comilla ActiveWear Knitwear",
      classification: "Export-Oriented Vertical Mill",
      sector: "Knitwear & RMG",
      cluster: "Comilla EPZ",
      address: "Plot 31, Comilla Export Processing Zone, Cumilla 3500",
      workforce: "1,000 - 1,400",
      web: "https://comillaactive-demo.com.bd",
      lat: 23.4381,
      lng: 91.1795,
      acc: 13,
      products: "Performance moisture-wicking gym tops, recycled-poly seamless leggings, technical teamwear jerseys",
      exportStatus: "Direct Exporter (100%)",
      markets: ["USA", "EU (Germany / Netherlands / France)", "Canada", "Australia"],
      moq: "1,000 pcs/color • 42 days",
      capacity: "380,000 pcs/month",
      certs: ["GRS Recycled", "OEKO-TEX Standard 100", "WRAP", "BSCI / amfori"],
      machinery: "28 Santoni seamless knitting machines, flatlock activewear sewing lines, heat-transfer sublimation",
      materials: "GRS recycled nylon/polyester, spandex elastane, reflective heat-seal transfers",
      needs: ["ERP / Production Software", "Corrugated & Poly Packaging", "CCTV & Fire Safety Compliance"],
      power: "1.3 MW EPZ power + backup, 38,000 sq ft roof",
      risk: 0.06,
      optIn: "Yes",
      verifiedDaysAgo: 70,
      refreshDueInDays: -10,
      status: "approved",
      auditNotes: "Eligible for 60-day WhatsApp refresh wave.",
      expContact: { name: "Ariful Haque", role: "Director Exports", phone: "+8801713776611", email: "exports@comillaactive-demo.com.bd", unlocks: 3 },
      procContact: { name: "Rashedul Islam", role: "Procurement Lead", phone: "+8801713776612", email: "procure@comillaactive-demo.com.bd", unlocks: 2 },
    },
    // PENDING AUDIT (3 realistic records with OCR mismatches / broker flags!)
    {
      id: "fac-00009",
      code: "UIX-00009",
      name: "Bhaluka Agro & Beverage Pack",
      classification: "Direct Manufacturer (Own Factory)",
      sector: "Plastics & Packaging",
      cluster: "Bhaluka Industrial Belt",
      address: "Plot 12, Seedstore Industrial Belt, Bhaluka, Mymensingh",
      workforce: "150 - 250",
      web: "https://bhalukaagro-demo.com.bd",
      lat: 24.3752,
      lng: 90.3788,
      acc: 28,
      products: "Food-grade PET beverage preforms, aseptic juice cartons, HDPE agricultural chemical drums",
      exportStatus: "Domestic Only",
      markets: ["Domestic Only"],
      moq: "10,000 pcs • 15 days",
      capacity: "800 metric tons/month",
      certs: ["ISO 9001:2015", "BRCGS Packaging"],
      machinery: "8 Husky PET preform machines, 4 blow molders, automated leak tester",
      materials: "Food-grade PET resin chips, HDPE blow-molding granules, masterbatch colorants",
      needs: ["Rooftop Solar EPC", "Industrial Machinery Upgrade", "Boiler & Steam Efficiency"],
      power: "1.1 MW REB, 30,000 sq ft clear-span steel roof",
      risk: 0.14,
      optIn: "Yes",
      verifiedDaysAgo: 1,
      refreshDueInDays: 59,
      status: "pending_audit",
      auditNotes: null,
      expContact: { name: "Habibullah Khan", role: "Commercial Manager", phone: "+8801718112233", email: "sales@bhalukaagro-demo.com.bd", unlocks: 0 },
      procContact: { name: "Sohel Rana", role: "Plant Purchase Officer", phone: "+8801718112234", email: "purchase@bhalukaagro-demo.com.bd", unlocks: 0 },
      aiOverrides: {
        ocrName: "Bhaluka Agro & Beverage Pack Ltd.",
        ocrAddress: "Plot 12, Seedstore Belt, Bhaluka, Mymensingh",
        ocrCerts: ["ISO 9001:2015"],
        reasons: ["Minor cert mismatch: Agent ticked BRCGS Packaging, OCR certificate scan only matched ISO 9001:2015."],
        summary: "Physical plant confirmed via gate & floor photos. Confirm BRCGS expiry date before publishing.",
      },
    },
    {
      id: "fac-00010",
      code: "UIX-00010",
      name: "Horizon Overseas Sourcing & Trading",
      classification: "Trading / Buying House (Broker Risk)",
      sector: "Knitwear & RMG",
      cluster: "Gazipur (Konabari / Sreepur)",
      address: "House 14, Road 7, Gulshan-1 Suite 4B, Dhaka (claims Gazipur unit)",
      workforce: "10 - 30",
      web: "https://facebook.com/horizonsourcingbd",
      lat: 23.7806,
      lng: 90.4193,
      acc: 95,
      products: "Polo shirts, denim jackets, woven shirts, leather belts (multi-category sourcing)",
      exportStatus: "Buying House / Agent",
      markets: ["EU (Germany / Netherlands / France)", "USA"],
      moq: "500 pcs • 35 days",
      capacity: "Flexible (sub-contracted)",
      certs: ["BSCI / amfori"],
      machinery: "",
      materials: "Outsourced",
      needs: ["ERP / Production Software"],
      power: "Commercial office tower grid",
      risk: 0.87,
      optIn: "No",
      verifiedDaysAgo: 0,
      refreshDueInDays: 60,
      status: "pending_audit",
      auditNotes: null,
      expContact: { name: "Jubayer Ahmed", role: "Managing Partner", phone: "+8801919001122", email: "info@horizonsourcing-demo.com", unlocks: 0 },
      procContact: { name: "Jubayer Ahmed", role: "Managing Partner", phone: "+8801919001122", email: "info@horizonsourcing-demo.com", unlocks: 0 },
      aiOverrides: {
        ocrName: "Horizon Overseas Associates (Buying House)",
        ocrAddress: "Gulshan-1, Road 7, Apt 4B, Dhaka 1212",
        ocrCerts: [],
        reasons: [
          "Visiting card explicitly reads 'Buying House' rather than manufacturer.",
          "GPS pin is inside Gulshan-1 commercial/residential zone, not Gazipur industrial cluster.",
          "Zero production machinery observed on floor visit.",
          "Commercial and procurement contacts share identical phone number.",
        ],
        summary: "HIGH BROKER RISK (0.87). Recommend clicking 'Flag as Broker' to keep UtpadonIndex broker-free.",
      },
    },
    {
      id: "fac-00011",
      code: "UIX-00011",
      name: "Dhaka Ceramic Tableware Ltd.",
      classification: "Direct Manufacturer (Own Factory)",
      sector: "Ceramics & Glass",
      cluster: "Dhaka EPZ (DEPZ)",
      address: "Plot 56, DEPZ Extension, Ganakbari, Savar, Dhaka",
      workforce: "500 - 750",
      web: "https://dhakaceramic-demo.com.bd",
      lat: 23.9487,
      lng: 90.2712,
      acc: 17,
      products: "Lead-free bone china dinner sets, stoneware coffee mugs, hospitality porcelain platters",
      exportStatus: "Direct Exporter (88% EU/USA)",
      markets: ["EU (Germany / Netherlands / France)", "USA", "UK"],
      moq: "3,000 pcs • 60 days",
      capacity: "620,000 pcs/month",
      certs: ["ISO 9001:2015", "SEDEX SMETA", "BSCI / amfori"],
      machinery: "2 Sacmi tunnel kilns (1,280°C), 14 isostatic plate presses, automated glazing robots",
      materials: "Imported kaolin clay, feldspar, silica quartz, lead-free glaze frits",
      needs: ["Boiler & Steam Efficiency", "Rooftop Solar EPC", "Corrugated & Poly Packaging"],
      power: "2.1 MW gas line + captive solar ready (40,000 sq ft)",
      risk: 0.11,
      optIn: "Yes",
      verifiedDaysAgo: 2,
      refreshDueInDays: 58,
      status: "pending_audit",
      auditNotes: null,
      expContact: { name: "Sharmin Sultana", role: "Head of Global Sales", phone: "+8801716554433", email: "export@dhakaceramic-demo.com.bd", unlocks: 0 },
      procContact: { name: "Fazlul Haque", role: "AGM Supply Chain", phone: "+8801716554434", email: "supply@dhakaceramic-demo.com.bd", unlocks: 0 },
      aiOverrides: {
        ocrName: "Dhaka Ceramic Tableware Ltd.",
        ocrAddress: "Plot 56, DEPZ Ext., Ganakbari, Savar",
        ocrCerts: ["ISO 9001:2015", "SEDEX SMETA", "BSCI / amfori"],
        reasons: ["Clean match across signboard, visiting card, and tunnel kiln floor photos."],
        summary: "Verified direct manufacturer ready for approval & payout credit.",
      },
    },
    // FLAGGED BROKER (1 record)
    {
      id: "fac-00012",
      code: "UIX-00012",
      name: "Global Thread International",
      classification: "Trading / Buying House (Broker Risk)",
      sector: "Woven Denim & Trousers",
      cluster: "Narayanganj (Fatullah / BSCIC)",
      address: "Banani Road 11, Level 6, Dhaka 1213",
      workforce: "10 - 20",
      web: "",
      lat: 23.7937,
      lng: 90.4043,
      acc: 120,
      products: "Denim, chinos, woven shirts (brokered orders)",
      exportStatus: "Buying House",
      markets: ["USA", "UK"],
      moq: "1,000 pcs",
      capacity: "N/A",
      certs: [],
      machinery: "",
      materials: "",
      needs: [],
      power: "Office suite",
      risk: 0.92,
      optIn: "No",
      verifiedDaysAgo: 10,
      refreshDueInDays: 50,
      status: "flagged_broker",
      auditNotes: "Confirmed buying house in Banani office tower. Excluded from buyer/vendor portals.",
      expContact: { name: "Kamal Uddin", role: "CEO", phone: "+8801711999888", email: "kamal@globalthread-fake.com", unlocks: 0 },
      procContact: { name: "Kamal Uddin", role: "CEO", phone: "+8801711999888", email: "kamal@globalthread-fake.com", unlocks: 0 },
    },
    // REJECTED (needs fix & resubmit)
    {
      id: "fac-00013",
      code: "UIX-00013",
      name: "Gazipur Stitch & Wash Ltd.",
      classification: "Direct Manufacturer (Own Factory)",
      sector: "Knitwear & RMG",
      cluster: "Gazipur (Konabari / Sreepur)",
      address: "Plot 44, Joydebpur Road, Gazipur 1700",
      workforce: "250 - 500",
      web: "",
      lat: 23.9721,
      lng: 90.3418,
      acc: 18,
      products: "Cotton polo shirts, pique knitwear, enzyme washed tees",
      exportStatus: "Mixed Export & Domestic",
      markets: ["EU (Germany / Netherlands / France)", "UK"],
      moq: "800 pcs • 35 days",
      capacity: "120,000 pcs/month",
      certs: ["OEKO-TEX Standard 100"],
      machinery: "95 Juki sewing machines, 2 washing drums, 14 circular knitters",
      materials: "24/1 combed cotton yarn, reactive dyes, woven neck labels",
      needs: ["Boiler & Steam Efficiency", "Rooftop Solar EPC"],
      power: "900 kW REB + 25,000 sq ft tin roof",
      risk: 0.16,
      optIn: "Yes",
      verifiedDaysAgo: 3,
      refreshDueInDays: 57,
      status: "rejected",
      auditNotes:
        "Gate signboard photo was blurry and procurement phone number was incomplete. Recapture gate signboard in daylight and verify procurement contact.",
      expContact: { name: "Rakibul Islam", role: "Commercial Manager", phone: "+8801718445511", email: "export@gazipurstitch-demo.com.bd", unlocks: 0 },
      procContact: { name: "Shohag Mia", role: "Procurement Officer", phone: "+88017184455", email: "proc@gazipurstitch-demo.com.bd", unlocks: 0 },
    },
    // NEEDS REFRESH (overdue 60-day re-verification)
    {
      id: "fac-00014",
      code: "UIX-00014",
      name: "Konabari Eco Dyeing & Knit",
      classification: "Export-Oriented Vertical Mill",
      sector: "Knitwear & RMG",
      cluster: "Gazipur (Konabari / Sreepur)",
      address: "Plot 9, Konabari BSCIC, Gazipur 1700",
      workforce: "500 - 1,000",
      web: "https://konabarieco-demo.com.bd",
      lat: 23.9810,
      lng: 90.3260,
      acc: 15,
      products: "Dyed single jersey, rib fabrics, organic cotton hoodies",
      exportStatus: "Direct Exporter (80%+)",
      markets: ["EU (Germany / Netherlands / France)", "Canada"],
      moq: "1,000 pcs • 40 days",
      capacity: "220,000 pcs/month",
      certs: ["GOTS Organic", "BSCI / amfori"],
      machinery: "22 Fukuhara circular knitters, 6 Sclavos dyeing vessels, 140 Juki lines",
      materials: "GOTS organic cotton yarn, softeners, enzyme wash chemicals",
      needs: ["ETP / Water Treatment Plant", "Dyes & Specialty Chemicals"],
      power: "1.6 MW captive gas + 38,000 sq ft roof",
      risk: 0.09,
      optIn: "Yes",
      verifiedDaysAgo: 72,
      refreshDueInDays: -12,
      status: "needs_refresh",
      auditNotes: "60-day WhatsApp refresh timed out — requires physical re-verification.",
      expContact: { name: "Tariqul Alam", role: "Head of Export", phone: "+8801719334422", email: "export@konabarieco-demo.com.bd", unlocks: 0 },
      procContact: { name: "Mizanur Rahman", role: "AGM Procurement", phone: "+8801719334423", email: "procurement@konabarieco-demo.com.bd", unlocks: 0 },
    },
  ];

  const factories: Factory[] = [];
  const contacts: FactoryContact[] = [];
  const evidence: FactoryEvidence[] = [];
  const payouts: AgentPayout[] = [];

  seedFactories.forEach((s, idx) => {
    const verifiedAt = daysAgoIso(s.verifiedDaysAgo);
    const refreshDue = daysFromNowIso(s.refreshDueInDays);
    const embedText = `${s.name} ${s.sector} ${s.cluster} ${s.products} ${s.certs.join(" ")} ${s.markets.join(" ")} ${s.machinery} ${s.materials}`;

    const ocrName = s.aiOverrides?.ocrName ?? s.name;
    const ocrAddress = s.aiOverrides?.ocrAddress ?? s.address;
    const ocrCerts = s.aiOverrides?.ocrCerts ?? s.certs;
    const norm = (str: string) => str.toLowerCase().replace(/[^a-z0-9]/g, "");

    const f: Factory = {
      id: s.id,
      factory_code: s.code,
      registered_name: s.name,
      entity_classification: s.classification,
      primary_sector: s.sector,
      industrial_cluster: s.cluster,
      physical_address: s.address,
      workforce_size: s.workforce,
      website_or_fb: s.web || null,
      gps_lat: s.lat,
      gps_lng: s.lng,
      gps_accuracy_m: s.acc,
      core_products: s.products,
      export_status: s.exportStatus,
      export_markets: s.markets,
      moq_lead_time: s.moq,
      monthly_capacity: s.capacity,
      certifications: s.certs,
      machinery_observed: s.machinery || null,
      raw_materials: s.materials || null,
      vendor_needs: s.needs,
      power_roof_profile: s.power,
      broker_risk_score: s.risk,
      ai_extracted_json: {
        ocr_factory_name: ocrName,
        ocr_address: ocrAddress,
        ocr_contact_name: s.expContact.name,
        ocr_phone: s.expContact.phone,
        ocr_certifications: ocrCerts,
        broker_risk_reasons:
          s.aiOverrides?.reasons ??
          (s.risk >= 0.5
            ? ["Elevated trading/buying house indicators detected."]
            : ["Consistent signboard, floor machinery, and industrial cluster GPS."]),
        field_comparisons: [
          {
            field: "registered_name",
            label: "Registered Factory Name",
            agentValue: s.name,
            ocrValue: ocrName,
            match: norm(ocrName).includes(norm(s.name).slice(0, 10)),
            confidence: s.risk >= 0.5 ? 0.61 : 0.96,
          },
          {
            field: "physical_address",
            label: "Physical Address",
            agentValue: s.address,
            ocrValue: ocrAddress,
            match: norm(ocrAddress).slice(0, 10) === norm(s.address).slice(0, 10),
            confidence: s.risk >= 0.5 ? 0.42 : 0.92,
          },
          {
            field: "certifications",
            label: "Compliance Certifications",
            agentValue: s.certs.join(", ") || "None",
            ocrValue: ocrCerts.join(", ") || "None",
            match: s.certs.length === ocrCerts.length,
            confidence: s.certs.length === ocrCerts.length ? 0.94 : 0.59,
          },
        ],
        model: "gemini-2.5-flash",
        enriched_at: verifiedAt,
        summary:
          s.aiOverrides?.summary ??
          (s.risk >= 0.5
            ? "Broker/intermediary risk flagged by Gemini Vision OCR analysis."
            : "High-confidence direct manufacturer verified against physical evidence."),
      },
      embedding: deterministicEmbedding(embedText),
      whatsapp_opt_in: s.optIn,
      last_verified_at: verifiedAt,
      next_refresh_due_at: refreshDue,
      status: s.status,
      submitted_by: DEMO_ACCOUNTS.agent.id,
      submitted_by_name: DEMO_ACCOUNTS.agent.full_name,
      submitted_by_code: DEMO_ACCOUNTS.agent.agent_code,
      audited_by:
        s.status === "approved" || s.status === "flagged_broker" || s.status === "rejected"
          ? DEMO_ACCOUNTS.admin.id
          : null,
      audit_notes: s.auditNotes,
      revision_count: 0,
      last_resubmitted_at: null,
      created_at: verifiedAt,
      updated_at: verifiedAt,
    };
    factories.push(f);

    contacts.push(
      {
        id: `cnt-exp-${s.code.toLowerCase()}`,
        factory_id: s.id,
        purpose: "commercial_export",
        full_name: s.expContact.name,
        designation: s.expContact.role,
        phone_e164: s.expContact.phone,
        email: s.expContact.email,
        is_whatsapp_active: true,
        unlock_count_30d: s.expContact.unlocks,
        created_at: verifiedAt,
      },
      {
        id: `cnt-proc-${s.code.toLowerCase()}`,
        factory_id: s.id,
        purpose: "procurement_vendor",
        full_name: s.procContact.name,
        designation: s.procContact.role,
        phone_e164: s.procContact.phone,
        email: s.procContact.email,
        is_whatsapp_active: true,
        unlock_count_30d: s.procContact.unlocks,
        created_at: verifiedAt,
      }
    );

    const evidenceTypes: FactoryEvidence["evidence_type"][] = [
      "gate_photo",
      "floor_photo",
      "visiting_card",
      "certificate",
    ];
    for (const et of evidenceTypes) {
      evidence.push({
        id: `ev-${s.code.toLowerCase()}-${et}`,
        factory_id: s.id,
        evidence_type: et,
        storage_path: `uix-evidence-raw/${s.code}/${et}.jpg`,
        preview_url: buildEvidenceSvgDataUri({
          factoryCode: s.code,
          factoryName: ocrName,
          evidenceType: et,
          gpsLat: s.lat,
          gpsLng: s.lng,
          accuracyM: s.acc,
          agentCode: DEMO_ACCOUNTS.agent.agent_code ?? "UIX-AGT-04",
          capturedAt: verifiedAt,
          accentNote:
            et === "certificate"
              ? ocrCerts.join(" • ") || "No Certificate Found"
              : `${s.expContact.name} • ${s.expContact.phone}`,
        }),
        ocr_raw_text: `OCR [${et}]: ${ocrName} | ${ocrAddress} | ${ocrCerts.join(", ")}`,
        captured_at: verifiedAt,
      });
    }

    if (s.status === "approved") {
      const needsPhoneAudit = idx === 1 || idx === 4 || idx === 6; // sample for audit demo
      const isHeldSample = idx === 6;
      payouts.push({
        id: `pay-${s.code.toLowerCase()}`,
        agent_id: DEMO_ACCOUNTS.agent.id,
        agent_name: DEMO_ACCOUNTS.agent.full_name,
        agent_code: DEMO_ACCOUNTS.agent.agent_code,
        factory_id: s.id,
        factory_code: s.code,
        factory_name: s.name,
        payout_type: "factory_visit",
        inspection_id: null,
        amount_bdt: AGENT_PAYOUT_PER_VISIT_BDT,
        status: idx < 4 ? "paid" : isHeldSample ? "held" : "pending",
        phone_audit_required: needsPhoneAudit,
        phone_audit_status: needsPhoneAudit
          ? idx === 1
            ? "passed"
            : "pending"
          : "not_required",
        phone_audit_notes:
          idx === 1
            ? "Confirmed direct MD office call — active washing floor."
            : isHeldSample
            ? "Initial verification call went to voicemail — retrying tomorrow."
            : null,
        paid_at: idx < 4 ? daysAgoIso(5) : null,
        created_at: verifiedAt,
      });
    }
  });

  const wallets: CreditWallet[] = [
    {
      user_id: DEMO_ACCOUNTS.vendor.id,
      balance: 18,
      subscription_tier: "vendor_pro_bdt",
      subscription_expires_at: daysFromNowIso(24),
      updated_at: now,
    },
    {
      user_id: DEMO_ACCOUNTS.buyer.id,
      balance: 24,
      subscription_tier: "buyer_pro_usd",
      subscription_expires_at: daysFromNowIso(21),
      updated_at: now,
    },
  ];

  const transactions: CreditTransaction[] = [
    {
      id: "txn-v-001",
      user_id: DEMO_ACCOUNTS.vendor.id,
      gateway: "sslcommerz",
      reference_id: "SSL-DEMO-2026-01",
      currency: "BDT",
      amount: 15000,
      credits_delta: 50,
      description: "Vendor Pro (BDT) monthly subscription — bKash",
      created_at: daysAgoIso(6),
    },
    {
      id: "txn-b-001",
      user_id: DEMO_ACCOUNTS.buyer.id,
      gateway: "paddle",
      reference_id: "txn_paddle_demo_01",
      currency: "USD",
      amount: 99,
      credits_delta: 30,
      description: "Global Buyer Pro (USD) monthly subscription",
      created_at: daysAgoIso(9),
    },
  ];

  const unlocks = [
    {
      id: "unl-demo-1",
      user_id: DEMO_ACCOUNTS.vendor.id,
      factory_id: "fac-00001",
      contact_id: "cnt-proc-uix-00001",
      credits_spent: 1,
      unlocked_at: daysAgoIso(3),
    },
    {
      id: "unl-demo-2",
      user_id: DEMO_ACCOUNTS.buyer.id,
      factory_id: "fac-00001",
      contact_id: "cnt-exp-uix-00001",
      credits_spent: 1,
      unlocked_at: daysAgoIso(2),
    },
  ];

  const whatsappLogs: WhatsAppRefreshLog[] = [
    {
      id: "wa-log-1",
      factory_id: "fac-00001",
      factory_code: "UIX-00001",
      factory_name: "Apex Knit Composite Ltd.",
      contact_phone: "+8801711882201",
      wa_message_id: "wamid.demo.out.001",
      direction: "outbound",
      message_type: "template",
      raw_content:
        "Assalamu Alaikum Rafiqul Islam, UtpadonIndex Verified (UIX-00001) theke bolchi. Ekhon ki export/production slot open ache? Kono notun machinery ba solar lagbe?",
      ai_parsed_update: null,
      created_at: daysAgoIso(18),
    },
    {
      id: "wa-log-2",
      factory_id: "fac-00001",
      factory_code: "UIX-00001",
      factory_name: "Apex Knit Composite Ltd.",
      contact_phone: "+8801711882201",
      wa_message_id: "wamid.demo.in.002",
      direction: "inbound",
      message_type: "audio",
      raw_content:
        "[Voice note .ogg • Banglish transcript]: Ji bhaiya, February te 2ta hoodie line open ache. Amra rooftop solar quote khujtesi 500 kW er jonno.",
      ai_parsed_update: {
        operational_status: "accepting_orders",
        moq_or_capacity_note: "2 hoodie lines open in February",
        vendor_needs_added: ["Rooftop Solar EPC"],
        summary_english: "Factory has 2 hoodie lines open and is actively seeking 500 kW rooftop solar quotes.",
      },
      created_at: daysAgoIso(18),
    },
  ];

  const inspections: InspectionRequest[] = [
    {
      id: "insp-demo-2",
      buyer_id: DEMO_ACCOUNTS.buyer.id,
      buyer_name: DEMO_ACCOUNTS.buyer.full_name,
      buyer_company: DEMO_ACCOUNTS.buyer.company_name,
      factory_id: "fac-00001",
      factory_code: "UIX-00001",
      factory_name: "Apex Knit Composite Ltd.",
      factory_address: factories.find((f) => f.id === "fac-00001")?.physical_address ?? null,
      factory_gps_lat: factories.find((f) => f.id === "fac-00001")?.gps_lat ?? null,
      factory_gps_lng: factories.find((f) => f.id === "fac-00001")?.gps_lng ?? null,
      industrial_cluster: "Gazipur (Konabari / Sreepur)",
      assigned_agent_id: null,
      assigned_agent_name: null,
      assigned_agent_code: null,
      amount_usd: 199,
      payment_reference: "txn_insp_demo_002",
      preferred_window: "Next 48 Hours (2:00 PM - 6:00 PM BST)",
      checklist_notes:
        "Inspect organic cotton knitting floor, verify GOTS certificate validity, confirm 1,500 pcs MOQ lead time.",
      status: "requested",
      report_url: null,
      report_checklist: [],
      report_photos: [],
      created_at: new Date(Date.now() - 38 * 3600 * 1000).toISOString(),
      updated_at: new Date(Date.now() - 38 * 3600 * 1000).toISOString(),
    },
    {
      id: "insp-demo-1",
      buyer_id: DEMO_ACCOUNTS.buyer.id,
      buyer_name: DEMO_ACCOUNTS.buyer.full_name,
      buyer_company: DEMO_ACCOUNTS.buyer.company_name,
      factory_id: "fac-00004",
      factory_code: "UIX-00004",
      factory_name: "Bengal Craft Tannery & Footwear",
      factory_address: factories.find((f) => f.id === "fac-00004")?.physical_address ?? null,
      factory_gps_lat: factories.find((f) => f.id === "fac-00004")?.gps_lat ?? null,
      factory_gps_lng: factories.find((f) => f.id === "fac-00004")?.gps_lng ?? null,
      industrial_cluster: "Hemayetpur Tannery Estate",
      assigned_agent_id: DEMO_ACCOUNTS.agent.id,
      assigned_agent_name: DEMO_ACCOUNTS.agent.full_name,
      assigned_agent_code: DEMO_ACCOUNTS.agent.agent_code ?? null,
      amount_usd: 199,
      payment_reference: "txn_insp_demo_001",
      preferred_window: "Next 48 Hours (10:00 AM - 2:00 PM BST)",
      checklist_notes:
        "Verify LWG Gold certificate expiry, show DESMA line running, confirm 500-pair leather boot lead time.",
      status: "assigned",
      report_url: null,
      report_checklist: [],
      report_photos: [],
      created_at: daysAgoIso(1),
      updated_at: daysAgoIso(1),
    },
  ];

  const taxonomyOptions: TaxonomyOption[] = [];
  const pushApproved = (category: TaxonomyCategory, labels: readonly string[]) => {
    labels.forEach((label, idx) => {
      const isBroker =
        category === "entity_classification" &&
        (label.toLowerCase().includes("trading") || label.toLowerCase().includes("broker"));
      taxonomyOptions.push({
        id: `tax-${category}-${idx + 1}`,
        category,
        label,
        description: null,
        is_broker_risk: isBroker,
        status: "approved",
        proposed_by: DEMO_ACCOUNTS.admin.id,
        proposed_by_name: DEMO_ACCOUNTS.admin.full_name,
        proposed_by_code: "ADMIN",
        reviewed_by: DEMO_ACCOUNTS.admin.id,
        review_notes: null,
        created_at: daysAgoIso(90),
        updated_at: daysAgoIso(90),
      });
    });
  };
  pushApproved("entity_classification", ENTITY_CLASSIFICATIONS);
  pushApproved("sector", SECTORS);
  pushApproved("industrial_cluster", INDUSTRIAL_CLUSTERS);
  pushApproved("certification", CERTIFICATIONS);
  pushApproved("vendor_need", VENDOR_NEEDS);

  // Seed 2 realistic pending agent proposals for Admin review
  taxonomyOptions.unshift(
    {
      id: "tax-prop-1",
      category: "sector",
      label: "Technical Textiles & PPE",
      description: "Observed medical gowns & flame-retardant workwear lines in Gazipur/DEPZ.",
      is_broker_risk: false,
      status: "pending",
      proposed_by: DEMO_ACCOUNTS.agent.id,
      proposed_by_name: DEMO_ACCOUNTS.agent.full_name,
      proposed_by_code: DEMO_ACCOUNTS.agent.agent_code,
      reviewed_by: null,
      review_notes: null,
      created_at: daysAgoIso(1),
      updated_at: daysAgoIso(1),
    },
    {
      id: "tax-prop-2",
      category: "industrial_cluster",
      label: "Mirsarai BSMSN Economic Zone",
      description: "New BEZA industrial plants opening near Chattogram corridor.",
      is_broker_risk: false,
      status: "pending",
      proposed_by: DEMO_ACCOUNTS.agent.id,
      proposed_by_name: DEMO_ACCOUNTS.agent.full_name,
      proposed_by_code: DEMO_ACCOUNTS.agent.agent_code,
      reviewed_by: null,
      review_notes: null,
      created_at: daysAgoIso(2),
      updated_at: daysAgoIso(2),
    }
  );

  const rbacRoles: RbacRole[] = DEFAULT_SEED_ROLES.map((r) => ({
    ...r,
    permissions: [...r.permissions],
    created_at: daysAgoIso(120),
    updated_at: daysAgoIso(120),
  }));

  const superAdminRole = rbacRoles.find((r) => r.slug === SUPER_ADMIN_SLUG)!;
  const opsManagerRole = rbacRoles.find((r) => r.slug === "ops_manager")!;
  const auditorRole = rbacRoles.find((r) => r.slug === "factory_auditor")!;

  const userRoleAssignments: UserRbacAssignment[] = [
    {
      user_id: DEMO_ACCOUNTS.admin.id,
      role_id: superAdminRole.id,
      assigned_by: DEMO_ACCOUNTS.admin.id,
      assigned_at: daysAgoIso(120),
    },
    {
      user_id: "11111111-1111-4111-8111-111111111105",
      role_id: opsManagerRole.id,
      assigned_by: DEMO_ACCOUNTS.admin.id,
      assigned_at: daysAgoIso(80),
    },
    {
      user_id: "11111111-1111-4111-8111-111111111106",
      role_id: auditorRole.id,
      assigned_by: DEMO_ACCOUNTS.admin.id,
      assigned_at: daysAgoIso(60),
    },
  ];

  const platformSettings: PlatformSettings = {
    agent_payout_bdt: AGENT_PAYOUT_PER_VISIT_BDT,
    inspection_payout_bdt: 1500,
    vendor_spam_cap_30d: VENDOR_SPAM_CAP_30D,
    max_gps_accuracy_m: 150,
    duplicate_radius_m: 50,
    phone_audit_sample_pct: 10,
    whatsapp_refresh_days: 60,
    inspection_fee_usd: 199,
    broker_risk_alert_threshold: 0.5,
    updated_by: DEMO_ACCOUNTS.admin.id,
    updated_at: daysAgoIso(15),
  };

  const adminAuditLogs: AdminAuditLog[] = [
    {
      id: "log-demo-1",
      actor_id: DEMO_ACCOUNTS.admin.id,
      actor_name: DEMO_ACCOUNTS.admin.full_name,
      action: "role.assigned",
      target_type: "user",
      target_id: "11111111-1111-4111-8111-111111111106",
      target_label: "Sadia Islam → Factory Auditor",
      metadata: { role_slug: "factory_auditor" },
      created_at: daysAgoIso(12),
    },
    {
      id: "log-demo-2",
      actor_id: DEMO_ACCOUNTS.admin.id,
      actor_name: DEMO_ACCOUNTS.admin.full_name,
      action: "factory.approved",
      target_type: "factory",
      target_id: "fac-00008",
      target_label: "UIX-00008 • Comilla ActiveWear Knitwear",
      metadata: { payout_bdt: 250 },
      created_at: daysAgoIso(9),
    },
    {
      id: "log-demo-3",
      actor_id: "11111111-1111-4111-8111-111111111105",
      actor_name: "Rafiq Ahmed",
      action: "inspection.assigned",
      target_type: "inspection",
      target_id: "insp-demo-1",
      target_label: "UIX-00004 → UIX-AGT-04",
      metadata: { amount_usd: 199 },
      created_at: daysAgoIso(1),
    },
    {
      id: "log-demo-4",
      actor_id: "11111111-1111-4111-8111-111111111106",
      actor_name: "Sadia Islam",
      action: "factory.flagged_broker",
      target_type: "factory",
      target_id: "fac-00012",
      target_label: "UIX-00012 • Broker Risk Review",
      metadata: { reason: "Trading office signboard detected" },
      created_at: daysAgoIso(3),
    },
    {
      id: "log-demo-5",
      actor_id: DEMO_ACCOUNTS.admin.id,
      actor_name: DEMO_ACCOUNTS.admin.full_name,
      action: "settings.initialized",
      target_type: "settings",
      target_id: "platform_settings",
      target_label: "Operational Guardrails v1.2",
      metadata: { agent_payout_bdt: 250, vendor_spam_cap_30d: 8 },
      created_at: daysAgoIso(15),
    },
  ];

  return {
    sequence: factories.length,
    profiles,
    factories,
    contacts,
    evidence,
    payouts,
    wallets,
    transactions,
    unlocks,
    whatsappLogs,
    inspections,
    taxonomyOptions,
    rbacRoles,
    userRoleAssignments,
    platformSettings,
    adminAuditLogs,
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __utpadonIndexStore: DemoStoreState | undefined;
}

export function getDemoStore(): DemoStoreState {
  if (!globalThis.__utpadonIndexStore) {
    globalThis.__utpadonIndexStore = createInitialStore();
  }
  return globalThis.__utpadonIndexStore;
}

export function maskContactsForUser(
  store: DemoStoreState,
  factoryId: string,
  userId: string | null,
  role: Profile["role"] | "public"
): MaskedFactoryContact[] {
  const list = store.contacts.filter((c) => c.factory_id === factoryId);
  const filtered =
    role === "vendor"
      ? list.filter((c) => c.purpose === "procurement_vendor")
      : role === "buyer"
      ? list.filter((c) => c.purpose === "commercial_export")
      : role === "admin"
      ? list
      : list.slice(0, 1);

  return filtered.map((c) => {
    const isUnlocked =
      role === "admin" ||
      Boolean(userId && store.unlocks.some((u) => u.user_id === userId && u.contact_id === c.id));
    const inCooldown = c.purpose === "procurement_vendor" && c.unlock_count_30d >= VENDOR_SPAM_CAP_30D;

    return {
      id: c.id,
      factory_id: c.factory_id,
      purpose: c.purpose,
      full_name: isUnlocked ? c.full_name : `${c.designation || "Verified Manager"}`,
      designation: c.designation,
      phone_display: isUnlocked ? c.phone_e164 : maskPhone(c.phone_e164),
      email_display: isUnlocked ? c.email : maskEmail(c.email),
      is_whatsapp_active: c.is_whatsapp_active,
      unlock_count_30d: c.unlock_count_30d,
      is_unlocked: isUnlocked,
      in_cooldown: inCooldown && !isUnlocked,
    };
  });
}

export function hydrateFactory(
  store: DemoStoreState,
  factory: Factory,
  userId: string | null,
  role: Profile["role"] | "public",
  includeEvidence = false
): FactoryWithContacts {
  return {
    ...factory,
    contacts: maskContactsForUser(store, factory.id, userId, role),
    evidence: includeEvidence ? store.evidence.filter((e) => e.factory_id === factory.id) : undefined,
  };
}

export function demoCheckNearby(lat: number, lng: number, radiusM = 50) {
  const store = getDemoStore();
  return store.factories
    .filter((f) => f.gps_lat !== null && f.gps_lng !== null)
    .map((f) => ({
      id: f.id,
      factory_code: f.factory_code,
      registered_name: f.registered_name,
      industrial_cluster: f.industrial_cluster,
      status: f.status,
      distance_m: haversineMeters(lat, lng, f.gps_lat!, f.gps_lng!),
    }))
    .filter((f) => f.distance_m <= radiusM)
    .sort((a, b) => a.distance_m - b.distance_m)
    .slice(0, 5);
}

export function demoUnlockContact(params: {
  userId: string;
  contactId: string;
  requiredPurpose: ContactPurpose;
  enforceSpamCap: boolean;
}) {
  const store = getDemoStore();
  const contact = store.contacts.find((c) => c.id === params.contactId);
  if (!contact) {
    return { ok: false as const, error: "CONTACT_NOT_FOUND", message: "Contact record not found." };
  }
  if (contact.purpose !== params.requiredPurpose) {
    return {
      ok: false as const,
      error: "PURPOSE_ISOLATION_VIOLATION",
      message: "Your account track cannot unlock this contact category.",
    };
  }

  const existing = store.unlocks.find(
    (u) => u.user_id === params.userId && u.contact_id === params.contactId
  );
  if (existing) {
    return {
      ok: true as const,
      already_unlocked: true,
      credits_spent: 0,
      new_balance: store.wallets.find((w) => w.user_id === params.userId)?.balance ?? 0,
      contact: {
        ...contact,
        phone_display: contact.phone_e164,
        email_display: contact.email,
        is_unlocked: true,
        in_cooldown: false,
      },
    };
  }

  if (params.enforceSpamCap && contact.unlock_count_30d >= VENDOR_SPAM_CAP_30D) {
    return {
      ok: false as const,
      error: "CONTACT_COOLDOWN",
      message: "This procurement contact has reached the 8-unlock / 30-day anti-spam cap and is in temporary cooldown.",
    };
  }

  const wallet = store.wallets.find((w) => w.user_id === params.userId);
  if (!wallet || wallet.balance < 1) {
    return {
      ok: false as const,
      error: "INSUFFICIENT_CREDITS",
      message: "Insufficient credits. Top up your wallet to unlock this verified contact.",
    };
  }

  wallet.balance -= 1;
  wallet.updated_at = new Date().toISOString();
  contact.unlock_count_30d += 1;

  store.unlocks.unshift({
    id: `unl-${Date.now()}`,
    user_id: params.userId,
    factory_id: contact.factory_id,
    contact_id: contact.id,
    credits_spent: 1,
    unlocked_at: new Date().toISOString(),
  });

  store.transactions.unshift({
    id: `txn-${Date.now()}`,
    user_id: params.userId,
    gateway: "system_unlock",
    reference_id: `unlock-${params.userId}-${contact.id}`,
    currency: "CREDITS",
    amount: 0,
    credits_delta: -1,
    description: `Unlocked ${contact.purpose.replace("_", " ")} contact (${contact.full_name})`,
    created_at: new Date().toISOString(),
  });

  return {
    ok: true as const,
    already_unlocked: false,
    credits_spent: 1,
    new_balance: wallet.balance,
    contact: {
      ...contact,
      phone_display: contact.phone_e164,
      email_display: contact.email,
      is_unlocked: true,
      in_cooldown: false,
    },
  };
}

export function demoGetUnlockedContacts(userId: string): ContactUnlockRecord[] {
  const store = getDemoStore();
  return store.unlocks
    .filter((u) => u.user_id === userId)
    .map((u) => {
      const f = store.factories.find((item) => item.id === u.factory_id);
      const c = store.contacts.find((item) => item.id === u.contact_id);
      if (!f || !c) return null;
      return {
        id: u.id,
        user_id: u.user_id,
        factory_id: f.id,
        factory_code: f.factory_code,
        factory_name: f.registered_name,
        primary_sector: f.primary_sector,
        industrial_cluster: f.industrial_cluster,
        contact_id: c.id,
        purpose: c.purpose,
        full_name: c.full_name,
        designation: c.designation,
        phone_e164: c.phone_e164,
        email: c.email,
        is_whatsapp_active: c.is_whatsapp_active,
        credits_spent: u.credits_spent,
        unlocked_at: u.unlocked_at,
      };
    })
    .filter((x): x is ContactUnlockRecord => x !== null);
}

export function demoCreditWallet(params: {
  userId: string;
  credits: number;
  tier: string | null;
  gateway: CreditTransaction["gateway"];
  referenceId: string;
  currency: CreditTransaction["currency"];
  amount: number;
  description: string;
}) {
  const store = getDemoStore();
  if (store.transactions.some((t) => t.reference_id === params.referenceId)) {
    const existing = store.wallets.find((w) => w.user_id === params.userId);
    return { ok: true, duplicate: true, balance: existing?.balance ?? 0 };
  }
  let wallet = store.wallets.find((w) => w.user_id === params.userId);
  if (!wallet) {
    wallet = {
      user_id: params.userId,
      balance: 0,
      subscription_tier: "free",
      subscription_expires_at: null,
      updated_at: new Date().toISOString(),
    };
    store.wallets.push(wallet);
  }
  wallet.balance += params.credits;
  if (params.tier) {
    wallet.subscription_tier = params.tier;
    wallet.subscription_expires_at = daysFromNowIso(30);
  }
  wallet.updated_at = new Date().toISOString();

  store.transactions.unshift({
    id: `txn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    user_id: params.userId,
    gateway: params.gateway,
    reference_id: params.referenceId,
    currency: params.currency,
    amount: params.amount,
    credits_delta: params.credits,
    description: params.description,
    created_at: new Date().toISOString(),
  });

  return { ok: true, duplicate: false, balance: wallet.balance };
}
