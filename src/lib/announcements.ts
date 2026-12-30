import type { LangCode } from "@/lib/i18n";

export type AnnouncementCategory =
  | "IMPORTANT_NOTICES"
  | "WATER_SUPPLY"
  | "ROAD_INFRASTRUCTURE"
  | "HEALTH_SANITATION"
  | "GOVERNMENT_SCHEMES"
  | "PUBLIC_ANNOUNCEMENTS"
  | "UPCOMING_EVENTS";

export type AnnouncementPriority = "urgent" | "important" | "normal";

export type SuggestionCategory =
  | "WATER_SUPPLY"
  | "ROAD_MAINTENANCE"
  | "ELECTRICITY_SUPPLY"
  | "TRAFFIC_DIVERSION"
  | "HEALTH_MEDICAL_CAMPS"
  | "GARBAGE_SANITATION"
  | "GOVERNMENT_SCHEMES"
  | "PUBLIC_EVENTS"
  | "EMERGENCY_ANNOUNCEMENTS"
  | "INFRASTRUCTURE_DEVELOPMENT"
  | "OTHER_DISTRICT_UPDATES";

export type SuggestionStatus =
  | "PENDING"
  | "MORE_INFO_REQUESTED"
  | "APPROVED"
  | "REJECTED";

export interface UpdateSuggestionRecord {
  suggestionId: string;
  title: string;
  category: SuggestionCategory;
  affectedLocation: string;
  description: string;
  expectedDate?: string | null;
  expectedEndDate?: string | null;
  informationSource?: string | null;
  additionalRemarks?: string | null;
  contactInfo?: string | null;
  attachmentName?: string | null;
  attachmentMime?: string | null;
  attachmentSize?: number | null;
  hasAttachment: boolean;
  citizenUserId: string;
  citizenName: string;
  status: SuggestionStatus;
  adminInfoRequest?: string | null;
  rejectionReason?: string | null;
  reviewedBy?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  publishedAnnouncementId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SUGGESTION_CATEGORIES: Array<{
  id: SuggestionCategory;
  label: LocalizedAnnouncementText;
  mappedAnnouncementCategory: AnnouncementCategory;
}> = [
  {
    id: "WATER_SUPPLY",
    label: {
      en: "Water Supply Updates",
      hi: "जल आपूर्ति अपडेट",
      mr: "पाणीपुरवठा अपडेट्स",
    },
    mappedAnnouncementCategory: "WATER_SUPPLY",
  },
  {
    id: "ROAD_MAINTENANCE",
    label: {
      en: "Road Construction & Maintenance",
      hi: "सड़क निर्माण एवं रखरखाव",
      mr: "रस्ते बांधकाम व देखभाल",
    },
    mappedAnnouncementCategory: "ROAD_INFRASTRUCTURE",
  },
  {
    id: "ELECTRICITY_SUPPLY",
    label: {
      en: "Electricity Supply & Maintenance",
      hi: "बिजली आपूर्ति एवं रखरखाव",
      mr: "वीजपुरवठा व देखभाल",
    },
    mappedAnnouncementCategory: "ROAD_INFRASTRUCTURE",
  },
  {
    id: "TRAFFIC_DIVERSION",
    label: {
      en: "Traffic Diversions & Road Closures",
      hi: "यातायात डायवर्जन और सड़क बंद",
      mr: "वाहतूक वळवणे व रस्ते बंद",
    },
    mappedAnnouncementCategory: "ROAD_INFRASTRUCTURE",
  },
  {
    id: "HEALTH_MEDICAL_CAMPS",
    label: {
      en: "Health & Medical Camps",
      hi: "स्वास्थ्य एवं चिकित्सा शिविर",
      mr: "आरोग्य व वैद्यकीय शिबिरे",
    },
    mappedAnnouncementCategory: "HEALTH_SANITATION",
  },
  {
    id: "GARBAGE_SANITATION",
    label: {
      en: "Garbage Collection & Sanitation",
      hi: "कचरा संग्रहण एवं स्वच्छता",
      mr: "कचरा संकलन व स्वच्छता",
    },
    mappedAnnouncementCategory: "HEALTH_SANITATION",
  },
  {
    id: "GOVERNMENT_SCHEMES",
    label: {
      en: "Government Schemes & Public Services",
      hi: "सरकारी योजनाएं एवं जन सेवाएं",
      mr: "शासकीय योजना व सार्वजनिक सेवा",
    },
    mappedAnnouncementCategory: "GOVERNMENT_SCHEMES",
  },
  {
    id: "PUBLIC_EVENTS",
    label: {
      en: "Public Events & Meetings",
      hi: "सार्वजनिक कार्यक्रम एवं बैठकें",
      mr: "सार्वजनिक कार्यक्रम व बैठका",
    },
    mappedAnnouncementCategory: "UPCOMING_EVENTS",
  },
  {
    id: "EMERGENCY_ANNOUNCEMENTS",
    label: {
      en: "Emergency Announcements",
      hi: "आपातकालीन घोषणाएं",
      mr: "आपत्कालीन घोषणा",
    },
    mappedAnnouncementCategory: "IMPORTANT_NOTICES",
  },
  {
    id: "INFRASTRUCTURE_DEVELOPMENT",
    label: {
      en: "Infrastructure Development",
      hi: "बुनियादी ढांचा विकास",
      mr: "पायाभूत सुविधा विकास",
    },
    mappedAnnouncementCategory: "ROAD_INFRASTRUCTURE",
  },
  {
    id: "OTHER_DISTRICT_UPDATES",
    label: {
      en: "Other District Updates",
      hi: "अन्य जिला अपडेट",
      mr: "इतर जिल्हा अपडेट्स",
    },
    mappedAnnouncementCategory: "PUBLIC_ANNOUNCEMENTS",
  },
];

export function mapSuggestionToAnnouncementCategory(
  category: SuggestionCategory
): AnnouncementCategory {
  return (
    SUGGESTION_CATEGORIES.find((c) => c.id === category)?.mappedAnnouncementCategory ??
    "PUBLIC_ANNOUNCEMENTS"
  );
}

export function getSuggestionCategoryLabel(
  category: SuggestionCategory,
  lang: LangCode = "en"
): string {
  const found = SUGGESTION_CATEGORIES.find((c) => c.id === category);
  return found ? found.label[lang] || found.label.en : category;
}

export interface LocalizedAnnouncementText {
  en: string;
  hi: string;
  mr: string;
}

export interface MunicipalAnnouncement {
  id: string;
  title: LocalizedAnnouncementText | string;
  description: LocalizedAnnouncementText | string;
  category: AnnouncementCategory;
  publishedAt: string;
  expiresAt?: string | null;
  priority: AnnouncementPriority;
  sourceUrl?: string | null;
  affectedAreas?: LocalizedAnnouncementText | string | null;
  additionalInfo?: LocalizedAnnouncementText | string | null;
  attachmentUrl?: string | null;
  isActive: boolean;
  /** Distinguishes development sample data from verified official NMC feed entries */
  isSample?: boolean;
}

export const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  "IMPORTANT_NOTICES",
  "WATER_SUPPLY",
  "ROAD_INFRASTRUCTURE",
  "HEALTH_SANITATION",
  "GOVERNMENT_SCHEMES",
  "PUBLIC_ANNOUNCEMENTS",
  "UPCOMING_EVENTS",
];

export const CATEGORY_LABELS: Record<
  AnnouncementCategory,
  LocalizedAnnouncementText
> = {
  IMPORTANT_NOTICES: {
    en: "Important Notices",
    hi: "महत्वपूर्ण सूचनाएं",
    mr: "महत्त्वाच्या सूचना",
  },
  WATER_SUPPLY: {
    en: "Water Supply Updates",
    hi: "जल आपूर्ति अपडेट",
    mr: "पाणीपुरवठा अपडेट्स",
  },
  ROAD_INFRASTRUCTURE: {
    en: "Road & Infrastructure",
    hi: "सड़क एवं बुनियादी ढांचा",
    mr: "रस्ते व पायाभूत सुविधा",
  },
  HEALTH_SANITATION: {
    en: "Health & Sanitation",
    hi: "स्वास्थ्य एवं स्वच्छता",
    mr: "आरोग्य व स्वच्छता",
  },
  GOVERNMENT_SCHEMES: {
    en: "Government Schemes",
    hi: "सरकारी योजनाएं",
    mr: "शासकीय योजना",
  },
  PUBLIC_ANNOUNCEMENTS: {
    en: "Public Announcements",
    hi: "सार्वजनिक घोषणाएं",
    mr: "सार्वजनिक जाहिराती",
  },
  UPCOMING_EVENTS: {
    en: "Upcoming Events",
    hi: "आगामी कार्यक्रम",
    mr: "आगामी कार्यक्रम",
  },
};

export const CATEGORY_BADGE_STYLES: Record<AnnouncementCategory, string> = {
  IMPORTANT_NOTICES:
    "bg-[#FDF0EA] text-[#A63D12] border-[#F0C8B6]",
  WATER_SUPPLY:
    "bg-[#EEF5FA] text-[#174E78] border-[#C9DFEE]",
  ROAD_INFRASTRUCTURE:
    "bg-[#FBF3E6] text-[#8C5616] border-[#EAD3AE]",
  HEALTH_SANITATION:
    "bg-[#ECF6F0] text-[#1E6748] border-[#C3E2D1]",
  GOVERNMENT_SCHEMES:
    "bg-[#F3F0FA] text-[#4C3882] border-[#D7CEF0]",
  PUBLIC_ANNOUNCEMENTS:
    "bg-[#F5F1EC] text-[#4A423B] border-[#E0D5C8]",
  UPCOMING_EVENTS:
    "bg-[#FDF2F4] text-[#8D2D43] border-[#F1CAD3]",
};

export const NEWS_SIDEBAR_COPY: Record<
  LangCode,
  {
    triggerLabel: string;
    headerEyebrow: string;
    headerTitle: string;
    headerSubtitle: string;
    closeLabel: string;
    activeCountSuffix: string;
    sampleBanner: string;
    searchPlaceholder: string;
    clearSearch: string;
    allCategories: string;
    importantBadge: string;
    urgentBadge: string;
    normalBadge: string;
    suggestUpdateBtn: string;
    mySuggestionsBtn: string;
    sampleBadge: string;
    officialBadge: string;
    publishedLabel: string;
    expiresLabel: string;
    readMore: string;
    showLess: string;
    officialSourceLink: string;
    visitOfficialSource: string;
    shareNotice: string;
    copiedNotice: string;
    closeModal: string;
    affectedAreasLabel: string;
    additionalInfoLabel: string;
    attachmentLabel: string;
    viewAllUpdates: string;
    showRecentOnly: string;
    emptyTitle: string;
    emptyDescription: string;
    resetFilters: string;
  }
> = {
  en: {
    triggerLabel: "Latest Updates",
    headerEyebrow: "Civic Bulletin",
    headerTitle: "LATEST UPDATES",
    headerSubtitle: "Nanded Municipal Corporation",
    closeLabel: "Close updates sidebar",
    activeCountSuffix: "Active",
    sampleBanner:
      "Showing sample development announcements. Verified official NMC updates will appear here once connected to the municipal admin feed.",
    searchPlaceholder: "Search announcements by title...",
    clearSearch: "Clear search",
    allCategories: "All",
    importantBadge: "Important",
    urgentBadge: "Urgent",
    normalBadge: "Normal",
    suggestUpdateBtn: "Suggest an Update",
    mySuggestionsBtn: "My Suggestions",
    sampleBadge: "Sample",
    officialBadge: "Official NMC",
    publishedLabel: "Published",
    expiresLabel: "Valid till",
    readMore: "Read More",
    showLess: "Show Less",
    officialSourceLink: "View Official Circular",
    visitOfficialSource: "Visit Official Source",
    shareNotice: "Share Notice",
    copiedNotice: "Copied!",
    closeModal: "Close",
    affectedAreasLabel: "Affected Areas / Location",
    additionalInfoLabel: "Additional Instructions",
    attachmentLabel: "Attached Document",
    viewAllUpdates: "View All Updates",
    showRecentOnly: "Show Recent Only",
    emptyTitle: "No matching announcements",
    emptyDescription:
      "There are currently no active announcements matching your search or selected category.",
    resetFilters: "Reset Filters",
  },
  hi: {
    triggerLabel: "ताज़ा अपडेट",
    headerEyebrow: "नागरिक बुलेटिन",
    headerTitle: "ताज़ा अपडेट",
    headerSubtitle: "नांदेड़ महानगरपालिका",
    closeLabel: "अपडेट साइडबार बंद करें",
    activeCountSuffix: "सक्रिय",
    sampleBanner:
      "विकास हेतु नमूना सूचनाएं दिखाई जा रही हैं। नगर निगम एडमिन फीड जुड़ने पर सत्यापित आधिकारिक सूचनाएं यहां दिखेंगी।",
    searchPlaceholder: "शीर्षक से सूचनाएं खोजें...",
    clearSearch: "खोज साफ़ करें",
    allCategories: "सभी",
    importantBadge: "महत्वपूर्ण",
    urgentBadge: "अत्यावश्यक",
    normalBadge: "सामान्य",
    suggestUpdateBtn: "अपडेट सुझाएं",
    mySuggestionsBtn: "मेरे सुझाव",
    sampleBadge: "नमूना",
    officialBadge: "आधिकारिक NMC",
    publishedLabel: "प्रकाशित",
    expiresLabel: "मान्य अवधि",
    readMore: "और पढ़ें",
    showLess: "कम दिखाएं",
    officialSourceLink: "आधिकारिक परिपत्र देखें",
    visitOfficialSource: "आधिकारिक स्रोत देखें",
    shareNotice: "सूचना साझा करें",
    copiedNotice: "कॉपी हो गया!",
    closeModal: "बंद करें",
    affectedAreasLabel: "प्रभावित क्षेत्र / स्थान",
    additionalInfoLabel: "अतिरिक्त निर्देश",
    attachmentLabel: "संलग्न दस्तावेज़",
    viewAllUpdates: "सभी अपडेट देखें",
    showRecentOnly: "केवल हाल के दिखाएं",
    emptyTitle: "कोई मेल खाती सूचना नहीं मिली",
    emptyDescription:
      "आपकी खोज या चयनित श्रेणी से मेल खाने वाली कोई सक्रिय सूचना उपलब्ध नहीं है।",
    resetFilters: "फ़िल्टर रीसेट करें",
  },
  mr: {
    triggerLabel: "ताज्या घडामोडी",
    headerEyebrow: "नागरी बुलेटिन",
    headerTitle: "ताज्या घडामोडी",
    headerSubtitle: "नांदेड वाघाळा शहर महानगरपालिका",
    closeLabel: "अपडेट साइडबार बंद करा",
    activeCountSuffix: "सक्रिय",
    sampleBanner:
      "विकासासाठी नमुना सूचना दाखवल्या आहेत. महानगरपालिका अ‍ॅडमिन फीड जोडल्यानंतर अधिकृत सूचना येथे दिसतील.",
    searchPlaceholder: "शीर्षकानुसार सूचना शोधा...",
    clearSearch: "शोध साफ करा",
    allCategories: "सर्व",
    importantBadge: "महत्त्वाचे",
    urgentBadge: "तातडीचे",
    normalBadge: "सामान्य",
    suggestUpdateBtn: "अपडेट सुचवा",
    mySuggestionsBtn: "माझ्या सूचना",
    sampleBadge: "नमुना",
    officialBadge: "अधिकृत NMC",
    publishedLabel: "प्रकाशित",
    expiresLabel: "अंतिम मुदत",
    readMore: "अधिक वाचा",
    showLess: "कमी दाखवा",
    officialSourceLink: "अधिकृत परिपत्रक पहा",
    visitOfficialSource: "अधिकृत स्रोत पहा",
    shareNotice: "सूचना शेअर करा",
    copiedNotice: "कॉपी केले!",
    closeModal: "बंद करा",
    affectedAreasLabel: "प्रभावित क्षेत्र / ठिकाण",
    additionalInfoLabel: "अतिरिक्त सूचना",
    attachmentLabel: "जोडलेले दस्तऐवज",
    viewAllUpdates: "सर्व अपडेट्स पहा",
    showRecentOnly: "फक्त अलीकडील पहा",
    emptyTitle: "जुळणाऱ्या सूचना आढळल्या नाहीत",
    emptyDescription:
      "तुमच्या शोधाशी किंवा निवडलेल्या श्रेणीशी जुळणारी कोणतीही सक्रिय सूचना सध्या उपलब्ध नाही.",
    resetFilters: "फिल्टर रीसेट करा",
  },
};

export function getLocalizedAnnouncementText(
  value: LocalizedAnnouncementText | string,
  lang: LangCode
): string {
  if (typeof value === "string") return value;
  return value[lang] || value.en;
}

export function isAnnouncementActive(
  item: MunicipalAnnouncement,
  referenceDate: Date = new Date()
): boolean {
  if (!item.isActive) return false;
  if (!item.expiresAt) return true;
  const expiryTime = new Date(item.expiresAt).getTime();
  if (Number.isNaN(expiryTime)) return true;
  return expiryTime > referenceDate.getTime();
}

export function sortAnnouncementsByDate(
  items: MunicipalAnnouncement[]
): MunicipalAnnouncement[] {
  return [...items].sort((a, b) => {
    const timeA = new Date(a.publishedAt).getTime();
    const timeB = new Date(b.publishedAt).getTime();
    return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
  });
}

/**
 * Sample Nanded Municipal Corporation announcements for development.
 * Structured to match future admin dashboard / database records.
 */
export const SAMPLE_MUNICIPAL_ANNOUNCEMENTS: MunicipalAnnouncement[] = [
  {
    id: "NMC-2026-001",
    title: {
      en: "Scheduled Water Supply Maintenance — Vazirabad & Shivaji Nagar Zones",
      hi: "निर्धारित जल आपूर्ति रखरखाव — वजीराबाद और शिवाजी नगर क्षेत्र",
      mr: "नियोजित पाणीपुरवठा देखभाल — वजीराबाद आणि शिवाजी नगर विभाग",
    },
    description: {
      en: "Due to essential valve replacement on the Vishnupuri rising main, morning water supply will be regulated at reduced pressure on 31 Dec 2026 between 6:00 AM and 11:00 AM. Citizens are requested to store adequate water in advance.",
      hi: "विष्णुपुरी राइजिंग मेन पर आवश्यक वाल्व बदलने के कारण ३१ दिसंबर २०२६ को सुबह ६:०० से ११:०० बजे के बीच कम दबाव से जल आपूर्ति की जाएगी। नागरिकों से अनुरोध है कि पहले से पर्याप्त पानी संग्रहित कर लें।",
      mr: "विष्णुपुरी रायझिंग मेनवरील अत्यावश्यक व्हॉल्व्ह दुरुस्तीमुळे ३१ डिसेंबर २०२६ रोजी सकाळी ६:०० ते ११:०० दरम्यान कमी दाबाने पाणीपुरवठा होईल. नागरिकांनी पुरेसा पाणीसाठा करून ठेवावा.",
    },
    category: "WATER_SUPPLY",
    publishedAt: "2026-12-29T09:00:00+05:30",
    expiresAt: "2027-01-02T23:59:59+05:30",
    priority: "important",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-002",
    title: {
      en: "Property Tax Rebate Window Extended Until 15 January",
      hi: "संपत्ति कर छूट की अवधि १५ जनवरी तक बढ़ाई गई",
      mr: "मालमत्ता कर सवलत मुदत १५ जानेवारीपर्यंत वाढवली",
    },
    description: {
      en: "Nanded Municipal Corporation has extended the early-settlement rebate on pending residential property tax dues. Payments can be completed at Ward Facilitation Centres or through the online citizen portal.",
      hi: "नांदेड़ महानगरपालिका ने बकाया आवासीय संपत्ति कर पर शीघ्र भुगतान छूट की अवधि बढ़ा दी है। भुगतान वार्ड सुविधा केंद्रों या ऑनलाइन नागरिक पोर्टल के माध्यम से किया जा सकता है।",
      mr: "नांदेड वाघाळा शहर महानगरपालिकेने थकीत निवासी मालमत्ता करावरील सवलत योजना वाढवली आहे. नागरिक प्रभाग सुविधा केंद्र किंवा ऑनलाइन पोर्टलद्वारे कर भरू शकतात.",
    },
    category: "IMPORTANT_NOTICES",
    publishedAt: "2026-12-28T14:30:00+05:30",
    expiresAt: "2027-01-16T23:59:59+05:30",
    priority: "important",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-003",
    title: {
      en: "Night Resurfacing & Traffic Diversion on Station Road Stretch",
      hi: "स्टेशन रोड खंड पर रात्रि सड़क डामरीकरण और यातायात डायवर्जन",
      mr: "स्टेशन रोड मार्गावर रात्रीचे डांबरीकरण व वाहतूक वळवणे",
    },
    description: {
      en: "Asphalt resurfacing between ITI Corner and Railway Station Chowk will be carried out nightly from 10:30 PM to 5:30 AM. Light vehicles are advised to use the VIP Road bypass.",
      hi: "आईटीआई कॉर्नर से रेलवे स्टेशन चौक के बीच रात १०:३० से सुबह ५:३० बजे तक डामरीकरण कार्य किया जाएगा। हल्के वाहनों को वीआईपी रोड बाईपास का उपयोग करने की सलाह दी जाती है।",
      mr: "आयटीआय कॉर्नर ते रेल्वे स्टेशन चौक दरम्यान रात्री १०:३० ते पहाटे ५:३० वाजेपर्यंत डांबरीकरण काम सुरू राहील. हलक्या वाहनांनी व्हीआयपी रोडचा पर्यायी मार्ग वापरावा.",
    },
    category: "ROAD_INFRASTRUCTURE",
    publishedAt: "2026-12-27T11:15:00+05:30",
    expiresAt: "2027-01-10T23:59:59+05:30",
    priority: "normal",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-004",
    title: {
      en: "Ward-Level Fogging & Vector Control Drive Across 16 Prabhags",
      hi: "१६ प्रभागों में वार्ड-स्तरीय फॉगिंग और वेक्टर नियंत्रण अभियान",
      mr: "१६ प्रभागांमध्ये प्रभागस्तरीय धूरफवारणी व कीटक नियंत्रण मोहीम",
    },
    description: {
      en: "NMC Health Department teams are conducting scheduled anti-larval spraying and evening fogging across residential lanes and open drains. Report stagnant water spots via SamadhanSetu.",
      hi: "मनपा स्वास्थ्य विभाग की टीमें आवासीय गलियों और खुले नालों में लार्वा-रोधी छिड़काव और शाम को फॉगिंग कर रही हैं। रुके हुए पानी की सूचना समाधानसेतु पर दें।",
      mr: "मनपा आरोग्य विभागामार्फत निवासी वस्त्या व मोकळ्या नाल्यांमध्ये अळीनाशक फवारणी आणि सायंकाळी धूरफवारणी सुरू आहे. पाणी साचलेल्या ठिकाणांची तक्रार समाधानसेतूवर नोंदवा.",
    },
    category: "HEALTH_SANITATION",
    publishedAt: "2026-12-26T16:00:00+05:30",
    expiresAt: null,
    priority: "normal",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-005",
    title: {
      en: "PM SVANidhi Street Vendor Micro-Credit Camp — Registration Open",
      hi: "पीएम स्वनिधि स्ट्रीट वेंडर माइक्रो-क्रेडिट शिविर — पंजीकरण खुला",
      mr: "पीएम स्वनिधी पथविक्रेता सूक्ष्म-कर्ज शिबिर — नोंदणी सुरू",
    },
    description: {
      en: "Eligible street vendors in Nanded city can apply for collateral-free working capital loans and digital onboarding assistance at the NMC Urban Livelihood Mission desk.",
      hi: "नांदेड़ शहर के पात्र पथविक्रेता मनपा शहरी आजीविका मिशन डेस्क पर बिना गारंटी कार्यशील पूंजी ऋण और डिजिटल ऑनबोर्डिंग सहायता के लिए आवेदन कर सकते हैं।",
      mr: "नांदेड शहरातील पात्र पथविक्रेते मनपा नागरी उपजीविका अभियान कक्षात तारणमुक्त खेळत्या भांडवलाच्या कर्जासाठी आणि डिजिटल नोंदणीसाठी अर्ज करू शकतात.",
    },
    category: "GOVERNMENT_SCHEMES",
    publishedAt: "2026-12-25T10:00:00+05:30",
    expiresAt: "2027-01-25T23:59:59+05:30",
    priority: "normal",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-006",
    title: {
      en: "24x7 Grievance Redressal Desk Operational for Multilingual Submissions",
      hi: "बहुभाषी शिकायतों के लिए २४x७ समाधान डेस्क सक्रिय",
      mr: "बहुभाषिक तक्रार निवारणासाठी २४x७ मदत कक्ष कार्यान्वित",
    },
    description: {
      en: "Citizens can now submit civic grievances in English, Hindi, or Marathi with automatic department routing and live tracking IDs directly through SamadhanSetu.",
      hi: "नागरिक अब समाधानसेतु के माध्यम से अंग्रेजी, हिंदी या मराठी में स्वचालित विभाग रूटिंग और लाइव ट्रैकिंग आईडी के साथ नागरिक शिकायतें दर्ज कर सकते हैं।",
      mr: "नागरिक आता समाधानसेतूद्वारे इंग्रजी, हिंदी किंवा मराठीमध्ये स्वयंचलित विभाग वर्गीकरण आणि थेट ट्रॅकिंग आयडीसह नागरी तक्रारी नोंदवू शकतात.",
    },
    category: "PUBLIC_ANNOUNCEMENTS",
    publishedAt: "2026-12-24T12:00:00+05:30",
    expiresAt: null,
    priority: "normal",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-007",
    title: {
      en: "Public Lokshahi Din & Citizen Grievance Hearing — 5 January 2027",
      hi: "लोकशाही दिन एवं नागरिक जनसुनवाई — ५ जनवरी २०२७",
      mr: "लोकशाही दिन व नागरिक तक्रार निवारण सुनावणी — ५ जानेवारी २०२७",
    },
    description: {
      en: "Municipal Commissioner and Department Heads will hold an open citizen hearing at the NMC Main Auditorium from 10:30 AM to 1:30 PM. Bring your SamadhanSetu tracking ID for priority review.",
      hi: "नगर आयुक्त और विभाग प्रमुख मनपा मुख्य सभागार में सुबह १०:३० से दोपहर १:३० बजे तक जनसुनवाई करेंगे। प्राथमिकता समीक्षा के लिए अपनी समाधानसेतु ट्रैकिंग आईडी साथ लाएं।",
      mr: "महानगरपालिका आयुक्त व विभागप्रमुखांच्या उपस्थितीत मनपा मुख्य सभागृहात सकाळी १०:३० ते दुपारी १:३० दरम्यान जनसुनावणी होणार आहे. प्राधान्य तपासणीसाठी समाधानसेतू ट्रॅकिंग आयडी सोबत आणावा.",
    },
    category: "UPCOMING_EVENTS",
    publishedAt: "2026-12-23T09:30:00+05:30",
    expiresAt: "2027-01-05T18:00:00+05:30",
    priority: "normal",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
  {
    id: "NMC-2026-EXPIRED",
    title: {
      en: "Expired Notice — Archive Test",
      hi: "समाप्त सूचना — संग्रह परीक्षण",
      mr: "कालबाह्य सूचना — चाचणी",
    },
    description: {
      en: "This announcement is intentionally expired to verify active-only filtering.",
      hi: "सक्रिय-केवल फ़िल्टरिंग जांचने के लिए यह सूचना समाप्त की गई है।",
      mr: "केवळ सक्रिय सूचना दाखवण्यासाठी ही सूचना कालबाह्य केली आहे.",
    },
    category: "PUBLIC_ANNOUNCEMENTS",
    publishedAt: "2026-11-01T10:00:00+05:30",
    expiresAt: "2026-12-01T23:59:59+05:30",
    priority: "normal",
    sourceUrl: null,
    isActive: true,
    isSample: true,
  },
];
